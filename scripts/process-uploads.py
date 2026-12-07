#!/usr/bin/env python3
"""Automatic processing of owner uploads (photos and videos).

Runs in GitHub Actions (.github/workflows/process-media.yml) after Pages CMS commits files
into public/uploads/. Nothing here needs the owner to run anything. See docs/MEDIA-PIPELINE.md.

What it does, idempotently:
  * images: auto-rotate, convert Display P3 etc. to sRGB, strip ALL metadata (EXIF/GPS/ICC/XMP),
    HEIC -> JPEG, long edge <= 2400 px, re-encode in the same format (size-capped), WebP variants
  * videos: H.264/AAC mp4, SDR bt709 (HDR is tone-mapped), upright, <= 720 px (540 px second pass),
    faststart, metadata (GPS) stripped, poster frame from a non-black moment
  * anything else (pdf, gif, tiff, ...) and anything too big/long/corrupt is REJECTED with a plain
    sentence in media-report.json; scripts/publish-gate.mjs then keeps it off the website
  * `--list-unreferenced` reports uploads no src/content/*.json mentions (never deletes)
All numeric limits live in scripts/media-limits.json (override with --limits).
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

STATIC_EXT = {".svg", ".ico"}  # passed through untouched; the build gate checks SVGs for scripts
IMAGE_EXT = {".jpg", ".jpeg", ".png", ".webp", ".heic", ".heif"}
VIDEO_EXT = {".mp4", ".mov", ".m4v", ".webm"}
DERIVED_RE = re.compile(r"-(\d+)w\.webp$|-poster\.webp$", re.I)
VARIANT_WIDTHS = (480, 800, 1280, 1600)
VARIANT_MARGIN = 100
WEBP_VARIANT_QUALITY = 70
POSTER_MAX_WIDTH = 800
PLACEMENT_MIN_WIDTH = {
    "heroImage": 1200,
    "aboutImage": 800,
    "partnershipImage": 800,
    "meetBobImage": 600,
}
REMOVED_MARK = "removed from the site"
MAX_KEPT_REMOVED = 20

DEFAULT_LIMITS = Path(__file__).resolve().parent / "media-limits.json"
REF_RE = re.compile(r"/uploads/[^\"\\\s,)<>]+")


def load_limits(path: Path | None = None) -> dict:
    lim = json.loads((path or DEFAULT_LIMITS).read_text("utf-8"))
    Image.MAX_IMAGE_PIXELS = int(lim["photo"]["maxPixels"])  # refuse decompression bombs
    return lim


def mb(n: int) -> str:
    return f"{n / 1048576:.0f}"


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
    def __init__(self, root: Path, baseline: bool, limits: dict):
        self.limits = limits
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


def encode(im: Image.Image, kind: str, quality: int | None = None) -> bytes:
    buf = io.BytesIO()
    if kind == "jpeg":
        im.save(buf, "JPEG", quality=quality or 86, optimize=True, progressive=True)
    elif kind == "png":
        im.save(buf, "PNG", optimize=True)
    else:
        im.save(buf, "WEBP", quality=quality or 85, method=6)
    return buf.getvalue()


JPEG_LADDER = (86, 80, 74, 68)
WEBP_LADDER = (85, 78, 70, 62)


def encode_capped(im: Image.Image, kind: str, cap: int) -> bytes | None:
    """Encode under the public size cap: lower quality first, then shrink (never below 1200 px long edge)."""
    ladder = {"jpeg": JPEG_LADDER, "webp": WEBP_LADDER}.get(kind, (None,))
    w, h = im.size
    for factor in (1.0, 0.85, 0.7, 0.55):
        cur = im
        if factor < 1.0:
            if max(w, h) * factor < 1200:
                break
            cur = im.resize((max(1, round(w * factor)), max(1, round(h * factor))), Image.LANCZOS)
        for q in ladder:
            data = encode(cur, kind, q)
            if len(data) <= cap:
                return data
    return None


def verify_clean(data: bytes) -> str | None:
    if b"Exif\x00\x00" in data or b"http://ns.adobe.com/xap" in data or b"eXIf" in data[:65536]:
        return "hidden photo information (EXIF/XMP) could not be removed"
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
    lim = ctx.limits["photo"]
    ext = path.suffix.lower()
    heic = ext in (".heic", ".heif")
    size_in = path.stat().st_size
    if size_in > lim["sourceMaxBytes"]:
        ctx.reject(
            url,
            f"This photo file is too big ({mb(size_in)} MB). Choose a photo under {mb(lim['sourceMaxBytes'])} MB.",
            digest,
        )
        return
    if heic and not HEIF_OK:
        ctx.reject(
            url,
            "This iPhone (HEIC) photo needs HEIC support on the server, so it was left as it is. "
            "Please upload it as a JPG, or set 'Most Compatible' in the iPhone camera settings.",
        )
        return
    try:
        with Image.open(path) as im:
            fmt = im.format
            if getattr(im, "n_frames", 1) > 1 and fmt in ("GIF", "PNG", "WEBP"):
                ctx.reject(url, "Animated pictures are not supported. Please upload a regular photo.", digest)
                return
            if fmt == "MPO":  # iPhone/camera JPEG with extra frames: use the first (main) picture
                im.seek(0)
            im.load()
            im = ImageOps.exif_transpose(im)
            im = to_srgb(im)
            kind = kind_of(ext)
            im = clean_for_save(im, kind)
            w, h = im.size
            long_edge = max(w, h)
            if long_edge > lim["longEdge"]:
                scale = lim["longEdge"] / long_edge
                size = (max(1, round(w * scale)), max(1, round(h * scale)))
                im = im.resize(size, Image.LANCZOS)
            data = encode_capped(im, kind, lim["outputMaxBytes"][kind])
    except Exception as e:  # noqa: BLE001
        ctx.reject(
            url,
            "This image could not be read (the file may be damaged or not a real photo), "
            f"so it was left as it is ({e.__class__.__name__}).",
            digest,
        )
        return
    if data is None:
        ctx.reject(url, "This photo is too detailed to shrink for the website. Choose a different photo.", digest)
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
            "format=duration:stream=width,height,duration,pix_fmt,color_transfer,color_primaries,color_space"
            ":stream_tags=rotate:stream_side_data=rotation",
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
        trc, prim = st.get("color_transfer", ""), st.get("color_primaries", "")
        hdr = trc in ("smpte2084", "arib-std-b67") or prim == "bt2020"
        return {
            "w": w, "h": h, "hdr": hdr,
            "seconds": float(dur) if dur not in (None, "N/A") else 0.0,
        }  # fmt: skip
    except Exception:  # noqa: BLE001
        return None


def even(n: float) -> int:
    return max(2, int(round(n / 2.0)) * 2)


def target_size(w: int, h: int, short_side: int) -> tuple[int, int]:
    """Scale down only: the SHORT side becomes <= short_side (720 landscape height / portrait width)."""
    if w > h:
        nh = min(short_side, h)
        nw = w * nh / h
    else:
        nw = min(short_side, w)
        nh = h * nw / w
    return even(nw), even(nh)


_FILTERS: set[str] | None = None


def ffmpeg_filters() -> set[str]:
    """Names of the filters this ffmpeg build has (probed once; empty set if the probe fails)."""
    global _FILTERS
    if _FILTERS is None:
        r = run(["ffmpeg", "-hide_banner", "-filters"])
        _FILTERS = set()
        for line in (r.stdout or "").splitlines():
            parts = line.split()
            if len(parts) >= 3 and len(parts[0]) == 3:
                _FILTERS.add(parts[1])
        # test hook: MEDIA_DISABLE_FILTERS=zscale,tonemap pretends this ffmpeg lacks them (exercises the fallbacks)
        _FILTERS -= {n for n in os.environ.get("MEDIA_DISABLE_FILTERS", "").split(",") if n}
    return _FILTERS


BT709_TAGS = ["-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709", "-color_range", "tv"]


def hdr_chains() -> list[tuple[str, str]]:
    """HDR -> SDR bt709 filter chains, best first. The last one only re-tags (never fails)."""
    f = ffmpeg_filters()
    chains: list[tuple[str, str]] = []
    if {"zscale", "tonemap", "format"} <= f:
        chains.append((
            "zscale+tonemap",
            "zscale=t=linear:npl=100,format=gbrpf32le,zscale=p=bt709,tonemap=tonemap=hable:desat=0,"
            "zscale=t=bt709:m=bt709:r=tv",
        ))  # fmt: skip
    if {"colorspace", "eq"} <= f:
        chains.append(("colorspace+eq", "colorspace=all=bt709:iall=bt2020:fast=1,eq=contrast=1.12:saturation=1.15"))
    chains.append(("retag-only", ""))
    return chains


def frame_stats(png: Path) -> tuple[float, float]:
    from PIL import ImageStat

    with Image.open(png) as im:
        st = ImageStat.Stat(im.convert("L"))
        return st.mean[0], st.stddev[0]


def make_poster(ctx: Ctx, mp4: Path, seconds: float) -> bool:
    """Poster from a frame that is not black: try several moments, keep the first bright enough, else the brightest."""
    poster = mp4.with_name(mp4.stem + "-poster.webp")
    last = max(0.0, seconds - 0.2)
    times: list[float] = []
    for t in (1.0, seconds * 0.15, seconds * 0.35, seconds * 0.5, seconds * 0.7, seconds * 0.85, 0.0):
        t = round(min(max(t, 0.0), last), 2)
        if t not in times:
            times.append(t)
    best: tuple[float, bytes] | None = None
    with tempfile.TemporaryDirectory() as td:
        png = Path(td) / "p.png"
        for ss in times:
            png.unlink(missing_ok=True)
            r = run(["ffmpeg", "-v", "error", "-y", "-ss", str(ss), "-i", str(mp4), "-frames:v", "1", str(png)])
            if r.returncode != 0 or not png.exists() or png.stat().st_size == 0:
                continue
            try:
                mean, dev = frame_stats(png)
                score = mean + dev
                if best is None or score > best[0]:
                    best = (score, png.read_bytes())
                if mean >= 25 and dev >= 6:
                    break
            except Exception:  # noqa: BLE001
                continue
        if best is None:
            return False
        try:
            with Image.open(io.BytesIO(best[1])) as im:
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


def encode_video(path: Path, tmp: Path, info: dict, tier: dict) -> bool:
    """One encode at one quality tier. HDR sources try each tone-mapping chain until one works."""
    nw, nh = target_size(info["w"], info["h"], tier["maxShortSide"])
    scale = f"scale={nw}:{nh}:flags=lanczos"
    attempts = hdr_chains() if info["hdr"] else [("sdr", "")]
    for _name, chain in attempts:
        vf = ",".join(x for x in (scale, chain, "format=yuv420p") if x)
        cmd = [
            "ffmpeg", "-v", "error", "-y", "-i", str(path),
            "-map", "0:v:0", "-map", "0:a:0?",
            "-vf", vf,
            "-c:v", "libx264", "-profile:v", "high", "-pix_fmt", "yuv420p", "-crf", str(tier["crf"]), "-preset", "medium",
            *(BT709_TAGS if info["hdr"] else []),
            "-c:a", "aac", "-b:a", "96k",
            "-map_metadata", "-1", "-map_chapters", "-1",
            "-movflags", "+faststart", "-f", "mp4", str(tmp),
        ]  # fmt: skip
        r = run(cmd)
        if r.returncode == 0 and tmp.exists() and tmp.stat().st_size > 0:
            return True
        tmp.unlink(missing_ok=True)
    return False


def process_video(ctx: Ctx, path: Path, url: str, digest: str) -> None:
    lim = ctx.limits["video"]
    if not shutil.which("ffmpeg") or not shutil.which("ffprobe"):
        ctx.reject(url, "Video processing is not available on the server (ffmpeg is missing).")
        return
    size_in = path.stat().st_size
    if size_in > lim["sourceMaxBytes"]:
        ctx.reject(
            url,
            f"This video file is too big ({mb(size_in)} MB). Choose a shorter clip, "
            f"or one under {mb(lim['sourceMaxBytes'])} MB.",
            digest,
        )
        return
    info = probe_video(path)
    if not info:
        ctx.reject(url, "This video could not be read (the file may be damaged), so it was left as it is.", digest)
        return
    if info["seconds"] > lim["maxSeconds"]:
        ctx.reject(
            url,
            f"This video is too long ({round(info['seconds'])} seconds). Choose a clip under {lim['maxSeconds']} seconds.",
            digest,
        )
        return
    dest = path if path.suffix.lower() == ".mp4" else unique_target(path.with_suffix(".mp4"))
    tmp = dest.with_name(".tmp-" + dest.name)
    size = 0
    done = False
    converted = False
    for tier in lim["tiers"]:  # first pass at normal quality, then lower quality / 540p before giving up
        if not encode_video(path, tmp, info, tier):
            continue
        converted = True
        size = tmp.stat().st_size
        if size <= lim["outputMaxBytes"]:
            done = True
            break
        tmp.unlink(missing_ok=True)
    if not done:
        tmp.unlink(missing_ok=True)
        if converted:
            ctx.reject(
                url,
                "This video is too big for the website even after shrinking it. Choose a shorter clip.",
                digest,
            )
        else:
            ctx.reject(url, "This video could not be converted (the file may be damaged), so it was left as it is.", digest)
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


def referenced_urls(ctx: Ctx) -> set[str]:
    """Every /uploads/... string mentioned anywhere in src/content/*.json (shared-asset protection)."""
    refs: set[str] = set()
    if ctx.content.is_dir():
        for f in sorted(ctx.content.glob("*.json")):
            refs.update(REF_RE.findall(f.read_text("utf-8")))
    return refs


def run_pipeline(root: Path, baseline: bool, limits: dict) -> Ctx:
    ctx = Ctx(root, baseline, limits)
    prev_by_path = {e["path"]: e for e in ctx.prev_report if isinstance(e, dict) and "path" in e}
    uploads = [p for p in scan(ctx.uploads) if not is_derived(p.name)]

    # 1. process unprocessed files (HEIC/MOV conversions change names, so work from a snapshot)
    for p in uploads:
        ext = p.suffix.lower()
        if ext in STATIC_EXT:
            continue
        url = ctx.url(p)
        digest = sha256(p)
        if ext not in IMAGE_EXT and ext not in VIDEO_EXT:
            ctx.reject(
                url,
                f"This file type ({ext or 'no extension'}) is not supported, so it is not shown on the website. "
                "Please upload a JPG, PNG or HEIC photo, or an MP4 or MOV video.",
                digest,
            )
            continue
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
    # delete orphaned derived files (uploads only), but never one that content still references
    refs = referenced_urls(ctx)
    for p in scan(ctx.uploads):
        if is_derived(p.name) and p not in expected_derived:
            if ctx.url(p) in refs:
                ctx.log.append(f"kept {ctx.url(p)}: still referenced by content")
                continue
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


def list_unreferenced(ctx: Ctx) -> int:
    """Report only. Source files are never deleted by this mode (or by any mode)."""
    refs = referenced_urls(ctx)
    n = 0
    for p in scan(ctx.uploads):
        if is_derived(p.name):
            continue
        url = ctx.url(p)
        stem = ctx.url(p.with_suffix(""))
        used = url in refs or any(r.startswith(stem + "-") and is_derived(r) for r in refs)
        if not used:
            n += 1
            print(f"unreferenced {url} ({p.stat().st_size // 1024} KB)")
    print(f"{n} unreferenced upload(s). Nothing was changed.")
    return 0


def main(argv=None) -> int:
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--root", default=str(Path(__file__).resolve().parent.parent))
    ap.add_argument("--check", action="store_true", help="show what would change; change nothing")
    ap.add_argument("--limits", default=str(DEFAULT_LIMITS), help="media limits JSON (default scripts/media-limits.json)")
    ap.add_argument(
        "--list-unreferenced",
        action="store_true",
        help="list uploads that no src/content/*.json mentions; changes and deletes nothing",
    )
    ap.add_argument(
        "--baseline",
        action="store_true",
        help="mark files already in public/uploads as processed WITHOUT modifying them (one-off)",
    )
    args = ap.parse_args(argv)
    root = Path(args.root).resolve()
    limits = load_limits(Path(args.limits))
    if args.list_unreferenced:
        return list_unreferenced(Ctx(root, False, limits))
    before = snapshot(root)
    work = root
    tmp = None
    if args.check:
        tmp = tempfile.TemporaryDirectory()
        work = Path(tmp.name)
        for sub in ("public/uploads", "public/demo-assets", "src/content", "src/lib"):
            if (root / sub).is_dir():
                shutil.copytree(root / sub, work / sub)
    ctx = run_pipeline(work, args.baseline, limits)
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
