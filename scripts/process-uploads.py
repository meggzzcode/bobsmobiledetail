#!/usr/bin/env python3
"""Automatic processing of owner uploads (photos and videos).

Runs in GitHub Actions (.github/workflows/process-media.yml) after Pages CMS commits files
into public/uploads/. Nothing here needs the owner to run anything. See docs/MEDIA-PIPELINE.md.

What it does, idempotently:
  * images: auto-rotate, strip ALL metadata (EXIF/GPS/ICC/XMP), HEIC -> JPEG, long edge <= 2400 px,
    re-encode in the same format, write responsive WebP variants
  * videos: H.264/AAC mp4, <= 720 px, faststart, metadata (GPS) stripped, poster frame
  * writes src/lib/{image-variants,media-state,video-manifest,media-report,photo-lastgood}.json
Python 3.9+, Pillow required, pillow_heif optional, ffmpeg/ffprobe needed only for videos.
"""

from __future__ import annotations

import argparse
import hashlib
import io
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

from PIL import Image, ImageOps

try:  # optional: HEIC/HEIF support
    import pillow_heif  # type: ignore

    pillow_heif.register_heif_opener()
    HEIF_OK = True
except Exception:  # noqa: BLE001 - any import problem simply disables HEIC
    HEIF_OK = False

try:
    from PIL import ImageCms
except Exception:  # noqa: BLE001
    ImageCms = None  # type: ignore

IMAGE_EXT = {".jpg", ".jpeg", ".png", ".webp", ".heic", ".heif"}
VIDEO_EXT = {".mp4", ".mov", ".m4v", ".webm"}
DERIVED_RE = re.compile(r"-(\d+)w\.webp$|-poster\.webp$", re.I)
VARIANT_WIDTHS = (480, 800, 1280, 1600)
MAX_LONG_EDGE = 2400
VARIANT_MARGIN = 100
WEBP_VARIANT_QUALITY = 70
MAX_VIDEO_SECONDS = 90
MAX_VIDEO_BYTES = 20 * 1024 * 1024
DELETE_ORIGINAL_ABOVE = 25 * 1024 * 1024
VIDEO_MAX_SIDE = 720
POSTER_MAX_WIDTH = 800
PLACEMENT_MIN_WIDTH = {
    "heroImage": 1200,
    "aboutImage": 800,
    "partnershipImage": 800,
    "meetBobImage": 600,
}
REMOVED_MARK = "removed from the site"
MAX_KEPT_REMOVED = 20

Image.MAX_IMAGE_PIXELS = 200_000_000  # iPhone 48 MP is ~48M; refuse absurd decompression bombs


# ------------------------------------------------------------------ helpers
def sha256(path: Path) -> str:
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for chunk in iter(lambda: f.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()


def dump_json(obj, level: int = 0) -> str:
    """Prettier-stable JSON: objects expanded, arrays of scalars inline."""
    pad, pad2 = "  " * level, "  " * (level + 1)
    if isinstance(obj, dict):
        if not obj:
            return "{}"
        items = [f"{pad2}{json.dumps(k)}: {dump_json(v, level + 1)}" for k, v in obj.items()]
        return "{\n" + ",\n".join(items) + "\n" + pad + "}"
    if isinstance(obj, list):
        if not obj:
            return "[]"
        if all(not isinstance(x, (dict, list)) for x in obj):
            return "[" + ", ".join(json.dumps(x) for x in obj) + "]"
        items = [f"{pad2}{dump_json(x, level + 1)}" for x in obj]
        return "[\n" + ",\n".join(items) + "\n" + pad + "]"
    return json.dumps(obj, ensure_ascii=False)


def read_json(path: Path, default):
    try:
        return json.loads(path.read_text("utf-8"))
    except Exception:  # noqa: BLE001
        return default


def write_json(path: Path, obj) -> None:
    text = dump_json(obj) + "\n"
    if path.exists() and path.read_text("utf-8") == text:
        return
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(text, "utf-8")


def atomic_write(dest: Path, data: bytes) -> None:
    tmp = dest.with_name(".tmp-" + dest.name)
    tmp.write_bytes(data)
    os.replace(tmp, dest)


class Ctx:
    def __init__(self, root: Path, baseline: bool):
        self.root = root
        self.uploads = root / "public" / "uploads"
        self.demo = root / "public" / "demo-assets"
        self.content = root / "src" / "content"
        self.lib = root / "src" / "lib"
        self.baseline = baseline
        self.state: dict[str, str] = read_json(self.lib / "media-state.json", {})
        self.prev_report: list[dict] = read_json(self.lib / "media-report.json", {}).get(
            "rejected", []
        )
        self.rejected: list[dict] = []
        self.reprocessed: set[str] = set()
        self.log: list[str] = []

    def url(self, p: Path) -> str:
        return "/" + p.relative_to(self.root / "public").as_posix()

    def fs(self, url: str) -> Path:
        return self.root / "public" / url.lstrip("/")

    def reject(self, url: str, reason: str, sha: str | None = None) -> None:
        entry = {"path": url, "reason": reason}
        if sha:
            entry["sha"] = sha
        self.rejected.append(entry)
        self.log.append(f"rejected {url}: {reason}")


def is_derived(name: str) -> bool:
    return bool(DERIVED_RE.search(name))


def scan(base: Path):
    if not base.is_dir():
        return
    for p in sorted(base.rglob("*")):
        if not p.is_file() or p.name.startswith("."):
            continue
        yield p


def rewrite_references(ctx: Ctx, old: str, new: str) -> int:
    count = 0
    if not ctx.content.is_dir():
        return 0
    for f in sorted(ctx.content.glob("*.json")):
        text = f.read_text("utf-8")
        needle = json.dumps(old)
        if needle in text:
            f.write_text(text.replace(needle, json.dumps(new)), "utf-8")
            count += 1
            ctx.log.append(f"updated reference {old} -> {new} in {f.name}")
    return count


def unique_target(path: Path) -> Path:
    if not path.exists():
        return path
    i = 2
    while True:
        cand = path.with_name(f"{path.stem}-{i}{path.suffix}")
        if not cand.exists():
            return cand
        i += 1


# ------------------------------------------------------------------ images
def to_srgb(im: Image.Image) -> Image.Image:
    icc = im.info.get("icc_profile")
    if im.mode == "CMYK" and not icc:
        return im.convert("RGB")
    if not icc or ImageCms is None:
        return im.convert("RGB") if im.mode == "CMYK" else im
    try:
        src = ImageCms.ImageCmsProfile(io.BytesIO(icc))
        if "srgb" in (ImageCms.getProfileDescription(src) or "").lower():
            return im.convert("RGB") if im.mode == "CMYK" else im
        dst = ImageCms.createProfile("sRGB")
        if im.mode == "RGB":
            return ImageCms.profileToProfile(im, src, dst, outputMode="RGB")
        if im.mode == "RGBA":
            r, g, b, a = im.split()
            rgb = ImageCms.profileToProfile(Image.merge("RGB", (r, g, b)), src, dst, outputMode="RGB")
            rgb.putalpha(a)
            return rgb
        if im.mode == "CMYK":
            return ImageCms.profileToProfile(im, src, dst, outputMode="RGB")
    except Exception:  # noqa: BLE001 - leave colours as they are
        pass
    return im.convert("RGB") if im.mode == "CMYK" else im


def clean_for_save(im: Image.Image, kind: str) -> Image.Image:
    for key in ("icc_profile", "exif", "xmp", "XML:com.adobe.xmp", "photoshop", "comment", "dpi"):
        im.info.pop(key, None)
    if kind == "jpeg":
        if im.mode == "RGBA" or im.mode == "LA" or im.mode == "P":
            rgba = im.convert("RGBA")
            bg = Image.new("RGB", rgba.size, (255, 255, 255))
            bg.paste(rgba, mask=rgba.getchannel("A"))
            return bg
        if im.mode not in ("RGB", "L"):
            return im.convert("RGB")
    elif kind == "webp":
        if im.mode not in ("RGB", "RGBA"):
            return im.convert("RGBA" if "A" in im.getbands() or "transparency" in im.info else "RGB")
    elif kind == "png":
        if im.mode not in ("1", "L", "LA", "P", "RGB", "RGBA"):
            return im.convert("RGBA" if "A" in im.getbands() else "RGB")
    return im


def encode(im: Image.Image, kind: str) -> bytes:
    buf = io.BytesIO()
    if kind == "jpeg":
        im.save(buf, "JPEG", quality=86, optimize=True, progressive=True)
    elif kind == "png":
        im.save(buf, "PNG", optimize=True)
    else:
        im.save(buf, "WEBP", quality=85, method=6)
    return buf.getvalue()


def verify_clean(data: bytes) -> str | None:
    try:
        chk = Image.open(io.BytesIO(data))
        chk.load()
        if len(chk.getexif()) > 0:
            return "EXIF metadata could not be removed"
        for key in ("exif", "xmp", "photoshop", "icc_profile", "XML:com.adobe.xmp"):
            if key in chk.info:
                return f"metadata ({key}) could not be removed"
    except Exception as e:  # noqa: BLE001
        return f"re-encoded image failed verification ({e.__class__.__name__})"
    return None


def kind_of(ext: str) -> str:
    return {".jpg": "jpeg", ".jpeg": "jpeg", ".heic": "jpeg", ".heif": "jpeg", ".png": "png"}.get(
        ext, "webp"
    )


def process_image(ctx: Ctx, path: Path, url: str, digest: str) -> None:
    ext = path.suffix.lower()
    heic = ext in (".heic", ".heif")
    if heic and not HEIF_OK:
        ctx.reject(
            url,
            "This iPhone (HEIC) photo needs HEIC support on the server, so it was left as it is. "
            "Please upload it as a JPG, or set 'Most Compatible' in the iPhone camera settings.",
        )
        return
    try:
        with Image.open(path) as im:
            im.load()
            if getattr(im, "n_frames", 1) > 1 and not heic:
                # animated: re-encoding would flatten it; keep as is
                ctx.state[url] = digest
                return
            im = ImageOps.exif_transpose(im)
            im = to_srgb(im)
            kind = kind_of(ext)
            im = clean_for_save(im, kind)
            w, h = im.size
            long_edge = max(w, h)
            if long_edge > MAX_LONG_EDGE:
                scale = MAX_LONG_EDGE / long_edge
                size = (max(1, round(w * scale)), max(1, round(h * scale)))
                im = im.resize(size, Image.LANCZOS)
            data = encode(im, kind)
    except Exception as e:  # noqa: BLE001
        ctx.reject(
            url,
            "This image could not be read (the file may be damaged or not a real photo), "
            f"so it was left as it is ({e.__class__.__name__}).",
            digest,
        )
        return
    problem = verify_clean(data)
    if problem:
        ctx.reject(url, f"This image was left as it is: {problem}.", digest)
        return
    dest = path
    if heic:
        dest = unique_target(path.with_suffix(".jpg"))
    atomic_write(dest, data)
    new_url = ctx.url(dest)
    if heic:
        path.unlink()
        ctx.state.pop(url, None)
        rewrite_references(ctx, url, new_url)
        ctx.log.append(f"converted {url} -> {new_url}")
    else:
        ctx.log.append(f"processed {url}")
    ctx.state[new_url] = sha256(dest)
    ctx.reprocessed.add(new_url)


def make_variants(ctx: Ctx, path: Path, url: str, force: bool) -> dict | None:
    try:
        with Image.open(path) as im:
            w, h = im.size
            widths = [n for n in VARIANT_WIDTHS if n < w - VARIANT_MARGIN]
            stem = path.with_suffix("")
            need = [n for n in widths if force or not Path(f"{stem}-{n}w.webp").exists()]
            if need:
                im.load()
                src = im
                if src.mode not in ("RGB", "RGBA"):
                    src = src.convert("RGBA" if "A" in src.getbands() or "transparency" in src.info else "RGB")
                for n in need:
                    out = src.resize((n, max(1, round(h * n / w))), Image.LANCZOS)
                    buf = io.BytesIO()
                    out.save(buf, "WEBP", quality=WEBP_VARIANT_QUALITY, method=6)
                    atomic_write(Path(f"{stem}-{n}w.webp"), buf.getvalue())
                ctx.log.append(f"variants {url}: {', '.join(map(str, need))}")
            return {"w": w, "h": h, "v": widths}
    except Exception:  # noqa: BLE001
        return None


# ------------------------------------------------------------------ videos
def run(cmd: list[str]) -> subprocess.CompletedProcess:
    return subprocess.run(cmd, capture_output=True, text=True)


def probe_video(path: Path) -> dict | None:
    r = run(
        [
            "ffprobe", "-v", "error", "-select_streams", "v:0",
            "-show_entries",
            "format=duration:stream=width,height,duration:stream_tags=rotate:stream_side_data=rotation",
            "-of", "json", str(path),
        ]
    )  # fmt: skip
    if r.returncode != 0:
        return None
    try:
        j = json.loads(r.stdout)
        st = j["streams"][0]
        w, h = int(st["width"]), int(st["height"])
        rot = 0
        for sd in st.get("side_data_list", []) or []:
            if "rotation" in sd:
                rot = int(float(sd["rotation"]))
        if "rotate" in st.get("tags", {}):
            rot = int(float(st["tags"]["rotate"]))
        if abs(rot) % 180 == 90:
            w, h = h, w
        dur = j.get("format", {}).get("duration") or st.get("duration")
        return {"w": w, "h": h, "seconds": float(dur) if dur not in (None, "N/A") else 0.0}
    except Exception:  # noqa: BLE001
        return None


def even(n: float) -> int:
    return max(2, int(round(n / 2.0)) * 2)


def target_size(w: int, h: int) -> tuple[int, int]:
    if w > h:  # landscape: height <= 720
        nh = min(VIDEO_MAX_SIDE, h)
        nw = w * nh / h
    else:  # portrait / square: width <= 720
        nw = min(VIDEO_MAX_SIDE, w)
        nh = h * nw / w
    return even(nw), even(nh)


def make_poster(ctx: Ctx, mp4: Path, seconds: float) -> bool:
    poster = mp4.with_name(mp4.stem + "-poster.webp")
    with tempfile.TemporaryDirectory() as td:
        png = Path(td) / "p.png"
        for ss in ("1", "0") if seconds > 1.2 else ("0",):
            r = run(["ffmpeg", "-v", "error", "-y", "-ss", ss, "-i", str(mp4), "-frames:v", "1", str(png)])
            if r.returncode == 0 and png.exists() and png.stat().st_size > 0:
                break
        else:
            return False
        try:
            with Image.open(png) as im:
                im = im.convert("RGB")
                if im.width > POSTER_MAX_WIDTH:
                    im = im.resize((POSTER_MAX_WIDTH, round(im.height * POSTER_MAX_WIDTH / im.width)), Image.LANCZOS)
                buf = io.BytesIO()
                im.save(buf, "WEBP", quality=80, method=6)
            atomic_write(poster, buf.getvalue())
            return True
        except Exception:  # noqa: BLE001
            return False


def video_entry(ctx: Ctx, mp4: Path, url: str) -> dict | None:
    info = probe_video(mp4)
    if not info:
        return None
    poster = mp4.with_name(mp4.stem + "-poster.webp")
    if not poster.exists() and not make_poster(ctx, mp4, info["seconds"]):
        return None
    return {
        "poster": ctx.url(poster),
        "w": info["w"],
        "h": info["h"],
        "bytes": mp4.stat().st_size,
        "seconds": round(info["seconds"], 1),
    }


def drop_oversized_original(ctx: Ctx, path: Path, url: str, reason: str) -> str:
    if path.stat().st_size > DELETE_ORIGINAL_ABOVE:
        path.unlink()
        ctx.state.pop(url, None)
        return reason + " The original file was also larger than 25 MB, so it was removed from the site to keep it small."
    return reason + " The original was kept but is not shown on the website."


def process_video(ctx: Ctx, path: Path, url: str, digest: str) -> None:
    if not shutil.which("ffmpeg") or not shutil.which("ffprobe"):
        ctx.reject(url, "Video processing is not available on the server (ffmpeg is missing).")
        return
    info = probe_video(path)
    if not info:
        ctx.reject(url, "This video could not be read (the file may be damaged), so it was left as it is.", digest)
        return
    if info["seconds"] > MAX_VIDEO_SECONDS:
        reason = (
            f"This video is {round(info['seconds'])} seconds long; the limit is {MAX_VIDEO_SECONDS} seconds. "
            "Please upload a shorter clip."
        )
        reason = drop_oversized_original(ctx, path, url, reason)
        ctx.reject(url, reason, digest if path.exists() else None)
        return
    nw, nh = target_size(info["w"], info["h"])
    dest = path if path.suffix.lower() == ".mp4" else unique_target(path.with_suffix(".mp4"))
    tmp = dest.with_name(".tmp-" + dest.name)
    cmd = [
        "ffmpeg", "-v", "error", "-y", "-i", str(path),
        "-map", "0:v:0", "-map", "0:a:0?",
        "-vf", f"scale={nw}:{nh}:flags=lanczos,format=yuv420p",
        "-c:v", "libx264", "-profile:v", "high", "-pix_fmt", "yuv420p", "-crf", "28", "-preset", "medium",
        "-c:a", "aac", "-b:a", "96k",
        "-map_metadata", "-1", "-map_chapters", "-1",
        "-movflags", "+faststart", "-f", "mp4", str(tmp),
    ]  # fmt: skip
    r = run(cmd)
    if r.returncode != 0 or not tmp.exists():
        tmp.unlink(missing_ok=True)
        ctx.reject(url, "This video could not be converted (the file may be damaged), so it was left as it is.", digest)
        return
    size = tmp.stat().st_size
    if size > MAX_VIDEO_BYTES:
        tmp.unlink()
        reason = (
            f"This video is still {size / 1048576:.0f} MB after compression; the limit is 20 MB. "
            "Please upload a shorter clip."
        )
        reason = drop_oversized_original(ctx, path, url, reason)
        ctx.reject(url, reason, digest if path.exists() else None)
        return
    os.replace(tmp, dest)
    new_url = ctx.url(dest)
    if dest != path:
        path.unlink()
        ctx.state.pop(url, None)
        rewrite_references(ctx, url, new_url)
        ctx.log.append(f"converted {url} -> {new_url}")
    else:
        ctx.log.append(f"processed {url} ({size // 1024} KB)")
    ctx.state[new_url] = sha256(dest)
    ctx.reprocessed.add(new_url)
    poster = dest.with_name(dest.stem + "-poster.webp")
    poster.unlink(missing_ok=True)  # regenerate from the new video


# ------------------------------------------------------------------ main flow
def photo_lastgood(ctx: Ctx, dims: dict) -> dict:
    last = read_json(ctx.lib / "photo-lastgood.json", {})
    photos = read_json(ctx.content / "photos.json", {})
    for field, min_w in PLACEMENT_MIN_WIDTH.items():
        val = photos.get(field)
        if not isinstance(val, str) or not val:
            continue
        if not val.startswith("/uploads/"):
            last[field] = val
            continue
        d = dims.get(val)
        if d and d["w"] >= min_w:
            last[field] = val
        else:
            ctx.log.append(
                f"{field} {val} is too small or unreadable (needs {min_w} px wide); keeping {last.get(field, 'nothing')}"
            )
    return {k: last[k] for k in PLACEMENT_MIN_WIDTH if k in last}


def run_pipeline(root: Path, baseline: bool) -> Ctx:
    ctx = Ctx(root, baseline)
    prev_by_path = {e["path"]: e for e in ctx.prev_report if isinstance(e, dict) and "path" in e}
    uploads = [p for p in scan(ctx.uploads) if not is_derived(p.name)]

    # 1. process unprocessed files (HEIC/MOV conversions change names, so work from a snapshot)
    for p in uploads:
        ext = p.suffix.lower()
        if ext not in IMAGE_EXT and ext not in VIDEO_EXT:
            continue
        url = ctx.url(p)
        digest = sha256(p)
        if ctx.state.get(url) == digest:
            continue
        prev = prev_by_path.get(url)
        if prev and prev.get("sha") == digest and prev.get("reason") and not (
            ext in (".heic", ".heif") and HEIF_OK
        ):
            ctx.rejected.append(prev)  # already judged this exact file: don't redo expensive work
            continue
        if baseline:
            ctx.state[url] = digest
            continue
        if ext in IMAGE_EXT:
            process_image(ctx, p, url, digest)
        else:
            process_video(ctx, p, url, digest)

    # 2. rebuild manifests from what is on disk now
    images: dict[str, dict] = {}
    videos: dict[str, dict] = {}
    expected_derived: set[Path] = set()
    live_urls: set[str] = set()
    for base in (ctx.uploads, ctx.demo):
        for p in scan(base):
            if is_derived(p.name):
                continue
            ext = p.suffix.lower()
            url = ctx.url(p)
            if ext in IMAGE_EXT and ext not in (".heic", ".heif"):
                if base is ctx.uploads and url not in ctx.state:
                    continue  # rejected / unprocessed: never published
                entry = make_variants(ctx, p, url, url in ctx.reprocessed)
                if entry:
                    images[url] = entry
                    live_urls.add(url)
                    expected_derived.update(Path(f"{p.with_suffix('')}-{n}w.webp") for n in entry["v"])
            elif ext == ".mp4" and base is ctx.uploads and url in ctx.state:
                entry = video_entry(ctx, p, url)
                if entry:
                    videos[url] = entry
                    live_urls.add(url)
                    expected_derived.add(p.with_name(p.stem + "-poster.webp"))
    # state: forget files that are gone
    for url in list(ctx.state):
        if not ctx.fs(url).exists():
            del ctx.state[url]
            ctx.log.append(f"forgot removed file {url}")
    # delete orphaned derived files (uploads only)
    for p in scan(ctx.uploads):
        if is_derived(p.name) and p not in expected_derived:
            p.unlink()
            ctx.log.append(f"deleted orphaned {ctx.url(p)}")

    # 3. report: current rejections + remembered removals (the file is gone, the owner may still ask why)
    seen = {e["path"] for e in ctx.rejected}
    removed_kept = [
        e for e in ctx.prev_report
        if isinstance(e, dict) and REMOVED_MARK in e.get("reason", "")
        and e.get("path") not in seen and not ctx.fs(e["path"]).exists()
    ]  # fmt: skip
    report = sorted(ctx.rejected, key=lambda e: e["path"]) + removed_kept[-MAX_KEPT_REMOVED:]

    last = photo_lastgood(ctx, images)
    write_json(ctx.lib / "image-variants.json", dict(sorted(images.items())))
    write_json(ctx.lib / "media-state.json", dict(sorted(ctx.state.items())))
    write_json(ctx.lib / "video-manifest.json", dict(sorted(videos.items())))
    write_json(ctx.lib / "media-report.json", {"rejected": report})
    write_json(ctx.lib / "photo-lastgood.json", last)
    return ctx


def snapshot(root: Path) -> dict[str, str]:
    snap = {}
    for sub in ("public/uploads", "public/demo-assets", "src/content", "src/lib"):
        base = root / sub
        if base.is_dir():
            for p in sorted(base.rglob("*")):
                if p.is_file():
                    snap[p.relative_to(root).as_posix()] = sha256(p)
    return snap


def main(argv=None) -> int:
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--root", default=str(Path(__file__).resolve().parent.parent))
    ap.add_argument("--check", action="store_true", help="show what would change; change nothing")
    ap.add_argument(
        "--baseline",
        action="store_true",
        help="mark files already in public/uploads as processed WITHOUT modifying them (one-off)",
    )
    args = ap.parse_args(argv)
    root = Path(args.root).resolve()
    before = snapshot(root)
    work = root
    tmp = None
    if args.check:
        tmp = tempfile.TemporaryDirectory()
        work = Path(tmp.name)
        for sub in ("public/uploads", "public/demo-assets", "src/content", "src/lib"):
            if (root / sub).is_dir():
                shutil.copytree(root / sub, work / sub)
    ctx = run_pipeline(work, args.baseline)
    after = snapshot(work)
    added = sorted(set(after) - set(before))
    removed = sorted(set(before) - set(after))
    changed = sorted(p for p in after if p in before and after[p] != before[p])
    prefix = "[check] would " if args.check else ""
    for line in ctx.log:
        print(("[check] " if args.check else "") + line)
    print(
        f"{prefix}add {len(added)}, change {len(changed)}, remove {len(removed)} files; "
        f"{len(ctx.rejected)} rejected."
    )
    if args.check:
        for label, items in (("add", added), ("change", changed), ("remove", removed)):
            for it in items:
                print(f"  {label} {it}")
    if tmp:
        tmp.cleanup()
    return 0


if __name__ == "__main__":
    sys.exit(main())
