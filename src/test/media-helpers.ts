// Shared helpers for the media-*.test.ts files (not a test file itself).
import { execFileSync, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

export const REPO = process.cwd();
export const SCRIPT = join(REPO, "scripts", "process-uploads.py");
export const LIMITS = join(REPO, "scripts", "media-limits.json");

const has = (cmd: string, args: string[]) =>
  spawnSync(cmd, args, { encoding: "utf8" }).status === 0;
export const HAS_PIL = has("python3", ["-c", "import PIL, numpy"]);
export const HAS_HEIF = HAS_PIL && has("python3", ["-c", "import pillow_heif"]);
export const HAS_FFMPEG = has("ffmpeg", ["-version"]) && has("ffprobe", ["-version"]);
export const HAS_GIT = has("git", ["--version"]) && has("bash", ["--version"]);
if (!HAS_PIL) console.warn("media tests skipped: python3 with Pillow and numpy is not available");
if (!HAS_FFMPEG) console.warn("media video tests skipped: ffmpeg/ffprobe is not available");

export function py(code: string): string {
  return execFileSync("python3", ["-c", code], { encoding: "utf8" });
}
export function ffmpeg(args: string[]) {
  execFileSync("ffmpeg", ["-v", "error", "-y", ...args]);
}
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function ffprobeJson(file: string, entries: string): any {
  return JSON.parse(
    execFileSync(
      "ffprobe",
      ["-v", "error", "-select_streams", "v:0", "-show_entries", entries, "-of", "json", file],
      { encoding: "utf8" },
    ),
  );
}

export function newRoot(prefix = "media-"): string {
  const root = mkdtempSync(join(tmpdir(), prefix));
  for (const dir of ["src/content", "src/lib", "public/uploads"])
    mkdirSync(join(root, dir), { recursive: true });
  return root;
}
export const up = (root: string, p: string) => join(root, "public", "uploads", p);
export const lib = (root: string, n: string) =>
  JSON.parse(readFileSync(join(root, "src", "lib", n), "utf8"));
export const sha = (p: string) => createHash("sha256").update(readFileSync(p)).digest("hex");

export function tree(dir: string, out: Record<string, string> = {}) {
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    if (e.isDirectory()) tree(p, out);
    else out[p] = sha(p);
  }
  return out;
}

/** media-limits.json with overrides merged one level deep; returns the file path for `--limits`. */
export function limitsFile(root: string, patch: Record<string, Record<string, unknown>>): string {
  const base = JSON.parse(readFileSync(LIMITS, "utf8"));
  for (const [k, v] of Object.entries(patch)) base[k] = { ...base[k], ...v };
  const p = join(root, "limits.json");
  writeFileSync(p, JSON.stringify(base));
  return p;
}

export function run(root: string, ...extra: string[]) {
  return spawnSync("python3", [SCRIPT, "--root", root, ...extra], { encoding: "utf8" });
}

export const rejection = (root: string, path: string): string | undefined =>
  (lib(root, "media-report.json").rejected as { path: string; reason: string }[]).find(
    (e) => e.path === path,
  )?.reason;

export const imgInfo = (
  p: string,
): { size: number[]; exif: number; format: string; frames: number; icc: boolean; px: number[] } =>
  JSON.parse(
    py(`
import json
from PIL import Image
im = Image.open(${JSON.stringify(p)})
rgb = im.convert("RGB")
print(json.dumps({"size": list(im.size), "exif": len(im.getexif()), "format": im.format,
  "frames": getattr(im, "n_frames", 1), "icc": "icc_profile" in im.info, "px": list(rgb.getpixel((im.size[0]//2, im.size[1]//2)))}))
`),
  );

/** Python snippet defining pic(w, h, shade, noise): a photo-like image (gradients, shapes, sensor noise). */
export const PIC_PY = `
import numpy as np
from PIL import Image, ImageDraw, ImageFilter
def pic(w, h, shade=0, noise=3.0, seed=1):
    rng = np.random.default_rng(seed)
    x = np.linspace(0, 1, w, dtype=np.float32)[None, :]
    y = np.linspace(0, 1, h, dtype=np.float32)[:, None]
    base = np.stack([60 + 150 * x + 20 * np.sin(6 * y + shade),
                     70 + 120 * y + 30 * np.cos(5 * x),
                     90 + 80 * (x * y) + shade % 40], axis=-1)
    base = base + rng.normal(0, noise, base.shape).astype(np.float32)
    im = Image.fromarray(np.clip(base, 0, 255).astype("uint8"), "RGB")
    d = ImageDraw.Draw(im)
    d.rectangle([w // 10, h // 10, w // 2, h // 2], fill=(200, 30, 30))
    d.ellipse([w // 2, h // 3, w - w // 8, h - h // 8], fill=(30, 80, 190))
    return im.filter(ImageFilter.GaussianBlur(0.8))
`;
