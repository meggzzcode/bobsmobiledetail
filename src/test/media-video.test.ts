// @vitest-environment node
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, readFileSync, rmSync, statSync } from "node:fs";
import { join } from "node:path";
import { afterAll, describe, expect, it, vi } from "vitest";

import { scanMedia } from "../../scripts/scan-public-output.mjs";
import {
  HAS_FFMPEG,
  HAS_PIL,
  ffmpeg,
  ffprobeJson,
  imgInfo,
  lib,
  limitsFile,
  newRoot,
  py,
  rejection,
  run,
  SCRIPT,
  tree,
  up,
} from "./media-helpers";

vi.setConfig({ testTimeout: 240_000, hookTimeout: 120_000 });
const d = HAS_PIL && HAS_FFMPEG ? describe : describe.skip;
const roots: string[] = [];
const fresh = () => {
  const r = newRoot("media-vid-");
  roots.push(r);
  return r;
};
afterAll(() => roots.forEach((r) => rmSync(r, { recursive: true, force: true })));

const probe = (f: string) =>
  ffprobeJson(
    f,
    "stream=width,height,pix_fmt,color_transfer,color_primaries,color_space,codec_name:stream_side_data=rotation:format=duration",
  );
/** mean and standard deviation of luma of one frame at time t (via ffmpeg -> PNG -> Pillow). */
function luma(file: string, t = 1): { mean: number; std: number } {
  const png = file + ".frame.png";
  ffmpeg(["-ss", String(t), "-i", file, "-frames:v", "1", png]);
  return JSON.parse(
    py(`
import json
from PIL import Image, ImageStat
s = ImageStat.Stat(Image.open(${JSON.stringify(png)}).convert("L"))
print(json.dumps({"mean": s.mean[0], "std": s.stddev[0]}))
`),
  );
}

d("videos: SDR output, rotation, tiers, limits, poster", () => {
  it.each([
    ["best available filters", ""],
    ["no zscale/tonemap (colorspace+eq fallback)", "zscale,tonemap"],
    ["no colour filters at all (re-tag only)", "zscale,tonemap,colorspace,eq"],
  ])(
    "tone-maps an HDR (HLG, bt2020, 10-bit) clip to SDR bt709 yuv420p without flattening it: %s",
    (_n, disabled) => {
      const root = fresh();
      const hdr = up(root, "hdr.mov");
      ffmpeg([
      "-f", "lavfi", "-i", "testsrc2=s=640x360:r=15:d=3",
      "-vf", "format=yuv420p10le,setparams=colorspace=bt2020nc:color_primaries=bt2020:color_trc=arib-std-b67",
      "-c:v", "libx265", "-x265-params", "log-level=error", "-pix_fmt", "yuv420p10le",
      "-color_primaries", "bt2020", "-color_trc", "arib-std-b67", "-colorspace", "bt2020nc", hdr,
    ]); // prettier-ignore
      expect(probe(hdr).streams[0].color_transfer).toBe("arib-std-b67");
      // reference: what a plain 8-bit conversion that ignores HDR would give (the old behaviour)
      const naive = join(root, "naive.mp4");
      ffmpeg([
        "-i",
        hdr,
        "-vf",
        "format=yuv420p",
        "-color_trc",
        "bt709",
        "-color_primaries",
        "bt709",
        "-colorspace",
        "bt709",
        naive,
      ]);
      const ref = luma(naive);
      const r = spawnSync("python3", [SCRIPT, "--root", root], {
        encoding: "utf8",
        env: { ...process.env, MEDIA_DISABLE_FILTERS: disabled },
      });
      expect(r.status, r.stderr).toBe(0);
      const out = up(root, "hdr.mp4");
      const s = probe(out).streams[0];
      expect(s.pix_fmt).toBe("yuv420p");
      expect(s.color_transfer).toBe("bt709");
      expect(s.color_primaries).toBe("bt709");
      expect(s.color_space).toBe("bt709");
      const got = luma(out);
      expect(got.mean).toBeGreaterThan(30);
      expect(got.mean).toBeLessThan(215);
      console.log(
        `[media-hdr] ${_n}: mean ${got.mean.toFixed(1)} std ${got.std.toFixed(1)} (naive ref ${ref.mean.toFixed(1)}/${ref.std.toFixed(1)})`,
      );
      expect(got.std).toBeGreaterThan(ref.std * 0.6); // not unreasonably flat compared with the naive reference
      expect(existsSync(up(root, "hdr.mov"))).toBe(false);
    },
  );

  it("outputs an iPhone-style rotated MOV (landscape pixels + 90 degree matrix) upright", () => {
    const root = fresh();
    const land = join(root, "land.mp4");
    ffmpeg([
      "-f",
      "lavfi",
      "-i",
      "testsrc2=s=1280x720:r=15:d=2",
      "-pix_fmt",
      "yuv420p",
      "-c:v",
      "libx264",
      land,
    ]);
    const mov = up(root, "IMG_0001.MOV");
    ffmpeg(["-display_rotation:v:0", "90", "-i", land, "-c", "copy", mov]);
    expect(JSON.stringify(probe(mov))).toContain("rotation");
    expect(run(root).status).toBe(0);
    const out = up(root, "IMG_0001.mp4");
    const s = probe(out).streams[0];
    expect([s.width, s.height]).toEqual([720, 1280]);
    expect(JSON.stringify(probe(out))).not.toContain("rotation");
    const man = lib(root, "video-manifest.json")["/uploads/IMG_0001.mp4"];
    expect([man.w, man.h]).toEqual([720, 1280]);
    const [pw = 0, ph = 0] = imgInfo(up(root, "IMG_0001-poster.webp")).size;
    expect(pw).toBeLessThan(ph);
  });

  it("scales a 1080x1920 portrait clip so its width is 720", () => {
    const root = fresh();
    ffmpeg([
      "-f",
      "lavfi",
      "-i",
      "testsrc2=s=1080x1920:r=10:d=2",
      "-pix_fmt",
      "yuv420p",
      "-c:v",
      "libx264",
      up(root, "p.mp4"),
    ]);
    expect(run(root).status).toBe(0);
    const s = probe(up(root, "p.mp4")).streams[0];
    expect([s.width, s.height]).toEqual([720, 1280]);
  });

  it("takes the poster from a non-black moment", () => {
    const root = fresh();
    ffmpeg([
      "-filter_complex",
      "color=c=black:s=320x240:r=15:d=3[a];testsrc2=s=320x240:r=15:d=3[b];[a][b]concat=n=2:v=1:a=0",
      "-f", "lavfi", "-i", "nullsrc", "-t", "6", "-pix_fmt", "yuv420p", "-c:v", "libx264", up(root, "fade.mp4"),
    ]); // prettier-ignore
    expect(run(root).status).toBe(0);
    const stats = JSON.parse(
      py(`
import json
from PIL import Image, ImageStat
s = ImageStat.Stat(Image.open(${JSON.stringify(up(root, "fade-poster.webp"))}).convert("L"))
print(json.dumps({"mean": s.mean[0], "std": s.stddev[0]}))
`),
    );
    expect(stats.mean).toBeGreaterThan(40);
    expect(stats.std).toBeGreaterThan(10);
  });

  it("second pass: when the first quality tier is too big, a lower tier / smaller size is used before rejecting", () => {
    const root = fresh();
    ffmpeg([
      "-f", "lavfi", "-i", "nullsrc=s=1280x720:r=15:d=3,geq=random(1)*255:128:128",
      "-pix_fmt", "yuv420p", "-c:v", "libx264", "-crf", "18", up(root, "noisy.mp4"),
    ]); // prettier-ignore
    const lim = limitsFile(root, {
      video: {
        outputMaxBytes: 700_000,
        tiers: [
          { crf: 18, maxShortSide: 720 },
          { crf: 38, maxShortSide: 360 },
        ],
      },
    });
    expect(run(root, "--limits", lim).status).toBe(0);
    expect(rejection(root, "/uploads/noisy.mp4")).toBeUndefined();
    const out = up(root, "noisy.mp4");
    expect(statSync(out).size).toBeLessThanOrEqual(700_000);
    expect(probe(out).streams[0].height).toBe(360); // second tier was used
    expect(lib(root, "video-manifest.json")["/uploads/noisy.mp4"].bytes).toBe(statSync(out).size);
  });

  it("rejects a video that cannot meet the output cap at any tier, with a plain sentence", () => {
    const root = fresh();
    ffmpeg([
      "-f", "lavfi", "-i", "nullsrc=s=640x360:r=15:d=3,geq=random(1)*255:128:128",
      "-pix_fmt", "yuv420p", "-c:v", "libx264", up(root, "huge.mp4"),
    ]); // prettier-ignore
    const lim = limitsFile(root, { video: { outputMaxBytes: 2_000 } });
    expect(run(root, "--limits", lim).status).toBe(0);
    expect(rejection(root, "/uploads/huge.mp4")).toBe(
      "This video is too big for the website even after shrinking it. Choose a shorter clip.",
    );
    expect(lib(root, "video-manifest.json")["/uploads/huge.mp4"]).toBeUndefined();
    expect(existsSync(up(root, "huge-poster.webp"))).toBe(false);
  });

  it("rejects a video over the duration cap, and a video file over the source size cap", () => {
    const root = fresh();
    ffmpeg([
      "-f",
      "lavfi",
      "-i",
      "color=c=blue:s=96x96:r=1:d=62",
      "-c:v",
      "libx264",
      up(root, "long.mp4"),
    ]);
    ffmpeg([
      "-f",
      "lavfi",
      "-i",
      "testsrc2=s=320x240:r=15:d=2",
      "-c:v",
      "libx264",
      up(root, "heavy.mp4"),
    ]);
    const lim = limitsFile(root, { video: { sourceMaxBytes: 5_000 } });
    expect(run(root, "--limits", lim).status).toBe(0);
    expect(rejection(root, "/uploads/long.mp4")).toBe(
      "This video is too long (62 seconds). Choose a clip under 60 seconds.",
    );
    expect(rejection(root, "/uploads/heavy.mp4")).toMatch(
      /^This video file is too big \(\d+ MB\)\. Choose a shorter clip, or one under \d+ MB\.$/,
    );
  });

  it("rejects corrupt video, strips video GPS tags, and is idempotent", () => {
    const root = fresh();
    ffmpeg([
      "-f", "lavfi", "-i", "testsrc2=s=640x360:r=15:d=2", "-f", "lavfi", "-i", "sine=d=2",
      "-c:v", "libx264", "-c:a", "aac", "-metadata", "location=+37.7749-122.4194/", "-shortest", up(root, "geo.mov"),
    ]); // prettier-ignore
    execFileSync("python3", [
      "-c",
      `open(${JSON.stringify(up(root, "bad.mp4"))}, "wb").write(b"\\x00\\x00\\x00\\x18ftypmp42" + b"junk" * 50)`,
    ]);
    expect(run(root).status).toBe(0);
    expect(rejection(root, "/uploads/bad.mp4")).toMatch(/could not be read|could not be converted/);
    const raw = readFileSync(up(root, "geo.mp4")).toString("latin1");
    expect(raw.includes("37.7749")).toBe(false);
    expect(raw.includes("©xyz")).toBe(false);
    const before = tree(root);
    expect(run(root).stdout).toMatch(/add 0, change 0, remove 0/);
    expect(tree(root)).toEqual(before);
    // the output scan agrees (video GPS tag rule) once the rejected file is out of the way
    rmSync(up(root, "bad.mp4"));
    expect(
      scanMedia({ dir: join(root, "public"), root }).filter((f) => f.rule.includes("GPS")),
    ).toEqual([]);
  });
});
