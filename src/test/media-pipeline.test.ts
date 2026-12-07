// @vitest-environment node
import { execFileSync, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

vi.setConfig({ testTimeout: 180_000, hookTimeout: 120_000 });

const REPO = process.cwd();
const SCRIPT = join(REPO, "scripts", "process-uploads.py");

const has = (cmd: string, args: string[]) =>
  spawnSync(cmd, args, { encoding: "utf8" }).status === 0;
const HAS_PIL = has("python3", ["-c", "import PIL"]);
const HAS_HEIF = HAS_PIL && has("python3", ["-c", "import pillow_heif"]);
const HAS_FFMPEG = has("ffmpeg", ["-version"]) && has("ffprobe", ["-version"]);
if (!HAS_PIL) {
  console.warn(
    "media-pipeline tests skipped: python3 with Pillow (pip install pillow) is not available",
  );
}
const d = HAS_PIL ? describe : describe.skip;

function py(code: string): string {
  return execFileSync("python3", ["-c", code], { encoding: "utf8" });
}
function ffmpeg(args: string[]) {
  execFileSync("ffmpeg", ["-v", "error", "-y", ...args]);
}

let root: string;
const up = (p: string) => join(root, "public", "uploads", p);
const lib = (n: string) => JSON.parse(readFileSync(join(root, "src", "lib", n), "utf8"));
const run = (...extra: string[]) =>
  spawnSync("python3", [SCRIPT, "--root", root, ...extra], { encoding: "utf8" });
const sha = (p: string) => createHash("sha256").update(readFileSync(p)).digest("hex");
function tree(dir: string, out: Record<string, string> = {}) {
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    if (e.isDirectory()) tree(p, out);
    else out[p] = sha(p);
  }
  return out;
}
const imgInfo = (p: string): { size: number[]; exif: number; format: string; gps: number } =>
  JSON.parse(
    py(`
import json
from PIL import Image
im = Image.open(${JSON.stringify(p)})
ex = im.getexif()
print(json.dumps({"size": list(im.size), "exif": len(ex), "format": im.format, "gps": len(ex.get_ifd(0x8825))}))
`),
  );

d("automatic media pipeline (scripts/process-uploads.py)", () => {
  let heicOk = false;
  beforeAll(() => {
    root = mkdtempSync(join(tmpdir(), "media-"));
    for (const dir of ["src/content", "src/lib", "public/uploads/work"]) {
      mkdirSync(join(root, dir), { recursive: true });
    }
    const u = JSON.stringify(join(root, "public", "uploads"));
    py(`
import os
from PIL import Image, ImageDraw
u = ${u}
def pic(w, h, shade=0):
    im = Image.new("RGB", (w, h))
    px = im.load()
    for x in range(0, w, 7):
        for y in range(0, h, 7):
            px[x, y] = ((x * 255 // w + shade) % 256, y * 255 // h, (x + y) % 256)
    d = ImageDraw.Draw(im)
    d.rectangle([w // 10, h // 10, w // 2, h // 2], fill=(200, 30, 30))
    return im.resize((w, h))
# iPhone-like: stored landscape 4032x3024, orientation 6 (rotate 90 cw), GPS block
im = pic(4032, 3024)
ex = Image.Exif()
ex[0x0112] = 6
ex[0x010F] = "Apple"
gps = ex.get_ifd(0x8825)
gps[1] = "N"; gps[2] = (37.0, 46.0, 29.0); gps[3] = "W"; gps[4] = (122.0, 25.0, 9.0)
im.save(os.path.join(u, "iphone.jpg"), "JPEG", quality=95, exif=ex)
pic(1500, 2000, 40).save(os.path.join(u, "work", "portrait.jpg"), "JPEG", quality=92)
pic(2000, 1200, 80).save(os.path.join(u, "work", "landscape.jpg"), "JPEG", quality=92)
pic(6000, 4000, 120).save(os.path.join(u, "huge.jpg"), "JPEG", quality=90)
pic(300, 200, 160).save(os.path.join(u, "small.jpg"), "JPEG", quality=92)
pic(1000, 700, 10).save(os.path.join(u, "logo.png"), "PNG")
open(os.path.join(u, "broken.jpg"), "wb").write(b"\\xff\\xd8\\xff not really a jpeg")
pic(1200, 800, 200).save(os.path.join(u, "small-hero.jpg"), "JPEG", quality=90)
`);
    heicOk = HAS_HEIF;
    if (heicOk) {
      py(`
import pillow_heif, os
from PIL import Image
pillow_heif.register_heif_opener()
Image.new("RGB", (1600, 1200), (10, 120, 200)).save(os.path.join(${u}, "shot.HEIC"), "HEIF")
`);
      writeFileSync(
        join(root, "src/content/gallery.json"),
        JSON.stringify({ items: [{ image: "/uploads/shot.HEIC" }] }, null, 2) + "\n",
      );
    }
    writeFileSync(
      join(root, "src/content/photos.json"),
      JSON.stringify({
        heroImage: "/demo-assets/hero.webp",
        aboutImage: "/uploads/small-hero.jpg",
        partnershipImage: "",
        meetBobImage: "",
      }),
    );
    if (HAS_FFMPEG) {
      ffmpeg([
        "-f",
        "lavfi",
        "-i",
        "testsrc=s=1280x720:r=15:d=3",
        "-f",
        "lavfi",
        "-i",
        "sine=d=3",
        "-c:v",
        "libx264",
        "-c:a",
        "aac",
        "-metadata",
        "location=+37.7749-122.4194/",
        "-shortest",
        up("clip.mov"),
      ]);
      ffmpeg([
        "-f",
        "lavfi",
        "-i",
        "color=c=blue:s=96x96:r=1:d=95",
        "-c:v",
        "libx264",
        up("long.mp4"),
      ]);
    }
  });
  afterAll(() => rmSync(root, { recursive: true, force: true }));

  let first: ReturnType<typeof run>;
  let hashes: Record<string, string>;

  it("runs to completion even with a corrupt file present", () => {
    first = run();
    expect(first.status, first.stderr + first.stdout).toBe(0);
    hashes = tree(root);
  });

  it("rotates an iPhone photo upright, strips EXIF and GPS, caps the long edge at 2400", () => {
    const i = imgInfo(up("iphone.jpg"));
    expect(i.size).toEqual([1800, 2400]);
    expect(i.exif).toBe(0);
    expect(i.gps).toBe(0);
    expect(i.format).toBe("JPEG");
    expect(readFileSync(up("iphone.jpg")).includes(Buffer.from("Apple"))).toBe(false);
    expect(lib("image-variants.json")["/uploads/iphone.jpg"]).toEqual({
      w: 1800,
      h: 2400,
      v: [480, 800, 1280, 1600],
    });
    expect(existsSync(up("iphone-480w.webp"))).toBe(true);
    expect(imgInfo(up("iphone-800w.webp")).size).toEqual([800, 1067]);
  });

  it("keeps aspect ratio and caps oversized photos", () => {
    expect(imgInfo(up("huge.jpg")).size).toEqual([2400, 1600]);
    expect(imgInfo(up("work/portrait.jpg")).size).toEqual([1500, 2000]);
    expect(imgInfo(up("work/landscape.jpg")).size).toEqual([2000, 1200]);
    const v = lib("image-variants.json");
    expect(v["/uploads/work/landscape.jpg"]).toEqual({
      w: 2000,
      h: 1200,
      v: [480, 800, 1280, 1600],
    });
    expect(v["/uploads/huge.jpg"].v).toEqual([480, 800, 1280, 1600]);
    expect(v["/uploads/logo.png"]).toEqual({ w: 1000, h: 700, v: [480, 800] });
    expect(imgInfo(up("logo.png")).format).toBe("PNG");
  });

  it("never upscales a low-res image and gives it no variants", () => {
    expect(imgInfo(up("small.jpg")).size).toEqual([300, 200]);
    expect(lib("image-variants.json")["/uploads/small.jpg"]).toEqual({ w: 300, h: 200, v: [] });
    expect(existsSync(up("small-480w.webp"))).toBe(false);
  });

  it("records processed hashes", () => {
    const st = lib("media-state.json");
    expect(st["/uploads/iphone.jpg"]).toBe(sha(up("iphone.jpg")));
    expect(st["/uploads/broken.jpg"]).toBeUndefined();
  });

  it("rejects an unreadable image in plain English and leaves it alone", () => {
    const rej = lib("media-report.json").rejected as { path: string; reason: string }[];
    const r = rej.find((e) => e.path === "/uploads/broken.jpg");
    expect(r?.reason).toMatch(/could not be read/);
    expect(existsSync(up("broken.jpg"))).toBe(true);
    expect(lib("image-variants.json")["/uploads/broken.jpg"]).toBeUndefined();
  });

  it.skipIf(!HAS_HEIF)("converts HEIC to JPG and rewrites content references", () => {
    expect(existsSync(up("shot.HEIC"))).toBe(false);
    expect(imgInfo(up("shot.jpg")).format).toBe("JPEG");
    expect(readFileSync(join(root, "src/content/gallery.json"), "utf8")).toContain(
      "/uploads/shot.jpg",
    );
    expect(readFileSync(join(root, "src/content/gallery.json"), "utf8")).not.toContain("HEIC");
    expect(lib("media-state.json")["/uploads/shot.jpg"]).toBeTruthy();
  });

  it.skipIf(!HAS_FFMPEG)(
    "converts a .mov to a faststart mp4 with poster and manifest entry",
    () => {
      expect(existsSync(up("clip.mov"))).toBe(false);
      const mp4 = up("clip.mp4");
      const man = lib("video-manifest.json")["/uploads/clip.mp4"];
      expect(man.bytes).toBe(statSync(mp4).size);
      expect(man.poster).toBe("/uploads/clip-poster.webp");
      expect(existsSync(up("clip-poster.webp"))).toBe(true);
      expect(man.h).toBe(720);
      expect(man.w).toBe(1280);
      expect(man.seconds).toBeGreaterThan(2);
      expect(man.seconds).toBeLessThan(4);
      // faststart: the moov atom comes before mdat
      const buf = readFileSync(mp4);
      expect(buf.indexOf("moov")).toBeGreaterThan(-1);
      expect(buf.indexOf("moov")).toBeLessThan(buf.indexOf("mdat"));
      const meta = execFileSync(
        "ffprobe",
        [
          "-v",
          "error",
          "-show_entries",
          "stream=codec_name,profile,pix_fmt:format_tags",
          "-of",
          "json",
          mp4,
        ],
        { encoding: "utf8" },
      );
      expect(meta).toContain("h264");
      expect(meta).toContain("yuv420p");
      expect(meta).not.toContain("location");
      expect(imgInfo(up("clip-poster.webp")).size[0]).toBeLessThanOrEqual(800);
    },
  );

  it.skipIf(!HAS_FFMPEG)("rejects a video longer than 60 seconds", () => {
    const rej = lib("media-report.json").rejected as { path: string; reason: string }[];
    const r = rej.find((e) => e.path === "/uploads/long.mp4");
    expect(r?.reason).toMatch(/too long \(95 seconds\)\. Choose a clip under 60 seconds\./);
    expect(lib("video-manifest.json")["/uploads/long.mp4"]).toBeUndefined();
  });

  it("a too-small photo placement does not replace the last good one", () => {
    const lg = lib("photo-lastgood.json");
    expect(lg.heroImage).toBe("/demo-assets/hero.webp");
    expect(lg.aboutImage).toBe("/uploads/small-hero.jpg"); // 1200 >= 800: suitable
    writeFileSync(
      join(root, "src/content/photos.json"),
      JSON.stringify({ heroImage: "/uploads/small.jpg", aboutImage: "/uploads/small.jpg" }),
    );
    expect(run().status).toBe(0);
    const after = lib("photo-lastgood.json");
    expect(after.heroImage).toBe("/demo-assets/hero.webp"); // small.jpg is 300 wide: not suitable
    expect(after.aboutImage).toBe("/uploads/small-hero.jpg");
    hashes = tree(root);
  });

  it("is idempotent: a second run changes nothing", () => {
    const second = run();
    expect(second.status).toBe(0);
    expect(tree(root)).toEqual(hashes);
    expect(second.stdout).toMatch(/add 0, change 0, remove 0/);
  });

  it("--check reports changes without making any", () => {
    py(`
from PIL import Image
Image.new("RGB", (900, 600), (1, 2, 3)).save(${JSON.stringify(up("new.jpg"))}, "JPEG")
`);
    const before = tree(root);
    const r = run("--check");
    expect(r.status).toBe(0);
    expect(r.stdout).toContain("[check]");
    expect(tree(root)).toEqual(before);
    expect(run().status).toBe(0);
    expect(existsSync(up("new-480w.webp"))).toBe(true);
    hashes = tree(root);
  });

  it("deleting an upload drops its manifest entries and variants", () => {
    rmSync(up("huge.jpg"));
    expect(run().status).toBe(0);
    expect(lib("image-variants.json")["/uploads/huge.jpg"]).toBeUndefined();
    expect(lib("media-state.json")["/uploads/huge.jpg"]).toBeUndefined();
    expect(existsSync(up("huge-480w.webp"))).toBe(false);
    expect(existsSync(up("huge-800w.webp"))).toBe(false);
  });

  it("baseline mode records existing files without modifying them", () => {
    const b = mkdtempSync(join(tmpdir(), "media-base-"));
    try {
      mkdirSync(join(b, "src/content"), { recursive: true });
      mkdirSync(join(b, "public/uploads"), { recursive: true });
      cpSync(up("small.jpg"), join(b, "public/uploads/raw.jpg"));
      // a file that has EXIF: must stay byte-identical under --baseline
      py(`
from PIL import Image
ex = Image.Exif(); ex[0x010F] = "Apple"
Image.new("RGB", (3000, 2000)).save(${JSON.stringify(join(b, "public/uploads/big.jpg"))}, "JPEG", exif=ex)
`);
      const before = sha(join(b, "public/uploads/big.jpg"));
      const r = spawnSync("python3", [SCRIPT, "--root", b, "--baseline"], { encoding: "utf8" });
      expect(r.status).toBe(0);
      expect(sha(join(b, "public/uploads/big.jpg"))).toBe(before);
      const st = JSON.parse(readFileSync(join(b, "src/lib/media-state.json"), "utf8"));
      expect(st["/uploads/big.jpg"]).toBe(before);
    } finally {
      rmSync(b, { recursive: true, force: true });
    }
  });
});
