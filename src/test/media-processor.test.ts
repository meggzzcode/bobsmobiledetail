// @vitest-environment node
import {
  cpSync,
  existsSync,
  mkdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { afterAll, describe, expect, it, vi } from "vitest";

import { imageMetadata } from "../../scripts/scan-public-output.mjs";
import {
  HAS_HEIF,
  HAS_PIL,
  PIC_PY,
  imgInfo,
  lib,
  limitsFile,
  newRoot,
  py,
  rejection,
  run,
  sha,
  tree,
  up,
} from "./media-helpers";

vi.setConfig({ testTimeout: 180_000, hookTimeout: 120_000 });
const d = HAS_PIL ? describe : describe.skip;
const roots: string[] = [];
const fresh = () => {
  const r = newRoot();
  roots.push(r);
  return r;
};
afterAll(() => roots.forEach((r) => rmSync(r, { recursive: true, force: true })));
const save = (root: string, code: string) =>
  py(`${PIC_PY}\nimport os\nu = ${JSON.stringify(join(root, "public", "uploads"))}\n${code}`);
const read = (p: string) => readFileSync(p);

/** Minimal valid ICC matrix profile for Display P3 (D50-adapted primaries, sRGB-like gamma 2.2). */
const P3_ICC_PY = `
import struct
def _s15(v): return struct.pack(">i", int(round(v * 65536)))
def _xyz(x, y, z): return b"XYZ " + b"\\0\\0\\0\\0" + _s15(x) + _s15(y) + _s15(z)
def _pad(b): return b + b"\\0" * (-len(b) % 4)
def p3_profile():
    desc = b"Display P3"
    tags = {
        b"desc": b"desc" + b"\\0\\0\\0\\0" + struct.pack(">I", len(desc) + 1) + desc + b"\\0" + b"\\0" * 4 + b"\\0" * 4 + b"\\0\\0" + b"\\0" + b"\\0" * 67,
        b"wtpt": _xyz(0.9642, 1.0, 0.8249),
        b"rXYZ": _xyz(0.51512, 0.24120, -0.00105),
        b"gXYZ": _xyz(0.29198, 0.69225, 0.04189),
        b"bXYZ": _xyz(0.15710, 0.06570, 0.78410),
        b"cprt": b"text" + b"\\0\\0\\0\\0" + b"none\\0",
    }
    curv = b"curv" + b"\\0\\0\\0\\0" + struct.pack(">I", 1) + struct.pack(">H", int(2.2 * 256)) + b"\\0\\0"
    for t in (b"rTRC", b"gTRC", b"bTRC"): tags[t] = curv
    n = len(tags)
    off = 128 + 4 + 12 * n
    table, body = b"", b""
    for sig, data in tags.items():
        data = _pad(data)
        table += sig + struct.pack(">II", off + len(body), len(data))
        body += data
    size = off + len(body)
    hdr = struct.pack(">I4sI4s4s4s", size, b"lcms", 0x02100000, b"mntr", b"RGB ", b"XYZ ")
    hdr += b"\\0" * 12 + b"acsp" + b"\\0" * 4 + b"\\0" * 4 + b"\\0" * 4 + b"\\0" * 8 + b"\\0" * 4
    hdr += struct.pack(">I", 0) + _s15(0.9642) + _s15(1.0) + _s15(0.8249)
    hdr = hdr.ljust(128, b"\\0")
    return hdr + struct.pack(">I", n) + table + body
`;

d("processor: metadata is never kept (every format)", () => {
  it("strips EXIF, GPS, XMP and ICC from JPEG, PNG and WebP output", () => {
    const root = fresh();
    save(
      root,
      `
ex = Image.Exif(); ex[0x0112] = 6; ex[0x010F] = "Apple"
g = ex.get_ifd(0x8825); g[1] = "N"; g[2] = (37.0, 46.0, 29.0); g[3] = "W"; g[4] = (122.0, 25.0, 9.0)
xmp = b'<x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#"><rdf:Description xmlns:exif="http://ns.adobe.com/exif/1.0/" exif:GPSLatitude="37,46.48N"/></rdf:RDF></x:xmpmeta>'
im = pic(1600, 1200)
im.save(os.path.join(u, "a.jpg"), "JPEG", quality=92, exif=ex, xmp=xmp)
im.save(os.path.join(u, "b.png"), "PNG", exif=ex)
im.save(os.path.join(u, "c.webp"), "WEBP", quality=90, exif=ex, xmp=xmp)
`,
    );
    for (const f of ["a.jpg", "b.png", "c.webp"]) {
      expect(
        imageMetadata(read(up(root, f))).length,
        `${f} input should carry metadata`,
      ).toBeGreaterThan(0);
    }
    expect(run(root).status).toBe(0);
    for (const f of ["a.jpg", "b.png", "c.webp"]) {
      const b = read(up(root, f));
      expect(imageMetadata(b), f).toEqual([]);
      expect(b.includes("Apple")).toBe(false);
      expect(imgInfo(up(root, f)).icc).toBe(false);
    }
    expect(imgInfo(up(root, "a.jpg")).size).toEqual([1200, 1600]); // orientation 6 applied
  });

  it("converts Display P3 to sRGB so colours do not shift, then drops the profile", () => {
    const root = fresh();
    save(
      root,
      `${P3_ICC_PY}
Image.new("RGB", (900, 700), (200, 60, 60)).save(os.path.join(u, "p3.jpg"), "JPEG", quality=100, subsampling=0, icc_profile=p3_profile())
Image.new("RGB", (900, 700), (128, 128, 128)).save(os.path.join(u, "gray.jpg"), "JPEG", quality=100, subsampling=0, icc_profile=p3_profile())
`,
    );
    expect(run(root).status).toBe(0);
    const p = imgInfo(up(root, "p3.jpg"));
    expect(p.icc).toBe(false);
    // P3 (200,60,60) is about sRGB (217,41,41): more saturated than the raw numbers
    expect(p.px[0]).toBeGreaterThan(208);
    expect(p.px[0]).toBeLessThan(228);
    expect(p.px[1]).toBeLessThan(52);
    expect(p.px[2]).toBeLessThan(52);
    const g = imgInfo(up(root, "gray.jpg")).px;
    expect(Math.abs(g[0]! - g[1]!)).toBeLessThanOrEqual(2); // neutral stays neutral
  });

  it("uses the main picture of an MPO (iPhone depth/extra frames) and strips its metadata", () => {
    const root = fresh();
    save(
      root,
      `
ex = Image.Exif(); ex[0x010F] = "Apple"
g = ex.get_ifd(0x8825); g[1] = "N"; g[2] = (37.0, 46.0, 29.0)
a = pic(1200, 800); b = pic(300, 200, 5)
a.save(os.path.join(u, "depth.jpg"), "MPO", save_all=True, append_images=[b], exif=ex)
print(Image.open(os.path.join(u, "depth.jpg")).format)
`,
    );
    expect(imageMetadata(read(up(root, "depth.jpg"))).length).toBeGreaterThan(0);
    expect(run(root).status).toBe(0);
    const i = imgInfo(up(root, "depth.jpg"));
    expect(i.format).toBe("JPEG");
    expect(i.frames).toBe(1);
    expect(i.size).toEqual([1200, 800]);
    expect(imageMetadata(read(up(root, "depth.jpg")))).toEqual([]);
    expect(rejection(root, "/uploads/depth.jpg")).toBeUndefined();
  });

  it("rejects animated pictures instead of publishing them with metadata", () => {
    const root = fresh();
    save(
      root,
      `
a = pic(400, 300); b = pic(400, 300, 50)
a.save(os.path.join(u, "anim.png"), "PNG", save_all=True, append_images=[b], duration=100, loop=0)
`,
    );
    expect(run(root).status).toBe(0);
    expect(rejection(root, "/uploads/anim.png")).toMatch(/Animated pictures are not supported/);
  });
});

d("processor: unsupported, corrupt, source limits", () => {
  it("rejects unsupported file types with a plain sentence and leaves the files alone", () => {
    const root = fresh();
    for (const n of ["menu.pdf", "scan.tiff", "doc.docx", "anim.gif", "weird.xyz", "noext"]) {
      writeFileSync(up(root, n), "not a media file " + n);
    }
    const before = tree(join(root, "public"));
    expect(run(root).status).toBe(0);
    expect(tree(join(root, "public"))).toEqual(before);
    for (const n of ["menu.pdf", "scan.tiff", "doc.docx", "anim.gif", "weird.xyz", "noext"]) {
      expect(rejection(root, "/uploads/" + n), n).toMatch(/is not supported, so it is not shown/);
    }
    expect(rejection(root, "/uploads/menu.pdf")).toContain("(.pdf)");
    expect(rejection(root, "/uploads/noext")).toContain("(no extension)");
  });

  it("rejects corrupt and empty images, without touching them", () => {
    const root = fresh();
    writeFileSync(up(root, "empty.jpg"), "");
    writeFileSync(
      up(root, "cut.jpg"),
      Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 16, 74, 70, 73, 70, 0, 1, 1]),
    );
    expect(run(root).status).toBe(0);
    expect(rejection(root, "/uploads/empty.jpg")).toMatch(/could not be read/);
    expect(rejection(root, "/uploads/cut.jpg")).toMatch(/could not be read/);
    expect(lib(root, "media-state.json")["/uploads/cut.jpg"]).toBeUndefined();
  });

  it("enforces the photo source cap with a short plain sentence", () => {
    const root = fresh();
    save(root, `pic(1800, 1200).save(os.path.join(u, "big.jpg"), "JPEG", quality=95)`);
    const lim = limitsFile(root, { photo: { sourceMaxBytes: 50_000 } });
    expect(run(root, "--limits", lim).status).toBe(0);
    expect(rejection(root, "/uploads/big.jpg")).toMatch(
      /^This photo file is too big \(\d+ MB\)\. Choose a photo under \d+ MB\.$/,
    );
    expect(lib(root, "image-variants.json")["/uploads/big.jpg"]).toBeUndefined();
  });

  it("keeps processed photos under the public size cap (quality, then size ladder) or rejects", () => {
    const root = fresh();
    save(root, `pic(3600, 2400, 3, 14.0).save(os.path.join(u, "noisy.jpg"), "JPEG", quality=96)`);
    const lim = limitsFile(root, {
      photo: { outputMaxBytes: { jpeg: 700_000, webp: 700_000, png: 700_000 } },
    });
    expect(run(root, "--limits", lim).status).toBe(0);
    expect(statSync(up(root, "noisy.jpg")).size).toBeLessThanOrEqual(700_000);
    expect(rejection(root, "/uploads/noisy.jpg")).toBeUndefined();

    const root2 = fresh();
    save(root2, `pic(3600, 2400, 3, 14.0).save(os.path.join(u, "noisy.jpg"), "JPEG", quality=96)`);
    const tiny = limitsFile(root2, {
      photo: { outputMaxBytes: { jpeg: 20_000, webp: 20_000, png: 20_000 } },
    });
    expect(run(root2, "--limits", tiny).status).toBe(0);
    expect(rejection(root2, "/uploads/noisy.jpg")).toMatch(/too detailed to shrink/);
  });

  it.skipIf(!HAS_HEIF)(
    "converts HEIC to JPG, rewrites references, and keeps the private GPS out",
    () => {
      const root = fresh();
      save(
        root,
        `
import pillow_heif
pillow_heif.register_heif_opener()
ex = Image.Exif(); g = ex.get_ifd(0x8825); g[1] = "N"; g[2] = (37.0, 46.0, 29.0)
pic(1600, 1200).save(os.path.join(u, "IMG_1.HEIC"), "HEIF", exif=ex)
`,
      );
      writeFileSync(
        join(root, "src/content/g.json"),
        JSON.stringify({ image: "/uploads/IMG_1.HEIC" }),
      );
      expect(run(root).status).toBe(0);
      expect(existsSync(up(root, "IMG_1.HEIC"))).toBe(false);
      expect(imageMetadata(read(up(root, "IMG_1.jpg")))).toEqual([]);
      expect(readFileSync(join(root, "src/content/g.json"), "utf8")).toContain(
        "/uploads/IMG_1.jpg",
      );
    },
  );
});

d("processor: idempotence, repeats, concurrency", () => {
  const makeSet = (root: string, names: string[]) =>
    save(
      root,
      names
        .map((n) => {
          const k = [...n].reduce((a, c) => a + c.charCodeAt(0), 0); // content depends on the name, not the order
          return `pic(2600, 1700, ${k % 90}, 3.0, ${k}).save(os.path.join(u, ${JSON.stringify(n)}), "JPEG", quality=94)`;
        })
        .join("\n"),
    );

  it("is byte-identical on the second run and manifests have stable key order", () => {
    const root = fresh();
    makeSet(root, ["zeta.jpg", "alpha.jpg", "mid.jpg"]);
    expect(run(root).status).toBe(0);
    const t1 = tree(root);
    const second = run(root);
    expect(second.stdout).toMatch(/add 0, change 0, remove 0/);
    expect(tree(root)).toEqual(t1);
    const keys = Object.keys(lib(root, "media-state.json"));
    expect(keys).toEqual([...keys].sort());
    // same files created in another order give identical manifests
    const root2 = fresh();
    makeSet(
      root2,
      ["zeta.jpg", "alpha.jpg", "mid.jpg"].reverse().sort((a, b) => b.localeCompare(a)),
    );
    expect(run(root2).status).toBe(0);
    for (const m of [
      "media-state.json",
      "image-variants.json",
      "media-report.json",
      "video-manifest.json",
    ]) {
      expect(readFileSync(join(root, "src/lib", m), "utf8")).toBe(
        readFileSync(join(root2, "src/lib", m), "utf8"),
      );
    }
  });

  it("an identical photo uploaded twice, or re-uploaded over itself, adds nothing new", () => {
    const root = fresh();
    makeSet(root, ["a.jpg"]);
    const original = readFileSync(up(root, "a.jpg"));
    writeFileSync(up(root, "b.jpg"), original); // same bytes, new name
    expect(run(root).status).toBe(0);
    // deterministic output: both names are valid, with byte-identical files (git stores one blob for them)
    expect(sha(up(root, "a.jpg"))).toBe(sha(up(root, "b.jpg")));
    expect(sha(up(root, "a-480w.webp"))).toBe(sha(up(root, "b-480w.webp")));
    const before = tree(root);
    // the owner picks the same original again for a.jpg: processing gives back the same bytes, so git sees no change
    writeFileSync(up(root, "a.jpg"), original);
    expect(run(root).status).toBe(0);
    expect(tree(root)).toEqual(before);
  });

  it("rapid consecutive uploads: the union is kept and earlier files are never touched", () => {
    const root = fresh();
    makeSet(root, ["one.jpg", "two.jpg"]);
    expect(run(root).status).toBe(0);
    const early = { one: sha(up(root, "one.jpg")), two: sha(up(root, "two.jpg")) };
    const earlyVariant = sha(up(root, "one-800w.webp"));
    save(
      root,
      `pic(2200, 1500, 99, 3.0, 9).save(os.path.join(u, "three.jpg"), "JPEG", quality=94)`,
    );
    expect(run(root).status).toBe(0);
    expect(sha(up(root, "one.jpg"))).toBe(early.one);
    expect(sha(up(root, "two.jpg"))).toBe(early.two);
    expect(sha(up(root, "one-800w.webp"))).toBe(earlyVariant);
    expect(Object.keys(lib(root, "media-state.json")).sort()).toEqual([
      "/uploads/one.jpg",
      "/uploads/three.jpg",
      "/uploads/two.jpg",
    ]);
    expect(Object.keys(lib(root, "image-variants.json")).length).toBe(3);
  });
});

d("processor: shared assets and unreferenced report", () => {
  it("never deletes an orphaned derivative that content still references; deletes unreferenced ones", () => {
    const root = fresh();
    save(root, `pic(1500, 1000).save(os.path.join(u, "keep.jpg"), "JPEG", quality=90)`);
    writeFileSync(up(root, "gone-800w.webp"), "orphan variant, still used");
    writeFileSync(up(root, "gone-480w.webp"), "orphan variant, unused");
    writeFileSync(
      join(root, "src/content/page.json"),
      JSON.stringify({ hero: "/uploads/gone-800w.webp" }),
    );
    expect(run(root).status).toBe(0);
    expect(existsSync(up(root, "gone-800w.webp"))).toBe(true);
    expect(existsSync(up(root, "gone-480w.webp"))).toBe(false);
  });

  it("--list-unreferenced reports files nothing mentions and deletes nothing", () => {
    const root = fresh();
    save(
      root,
      `pic(1500, 1000).save(os.path.join(u, "used.jpg"), "JPEG", quality=90)
pic(1500, 1000, 3).save(os.path.join(u, "unused.jpg"), "JPEG", quality=90)
pic(1500, 1000, 7).save(os.path.join(u, "shared.jpg"), "JPEG", quality=90)`,
    );
    writeFileSync(
      join(root, "src/content/a.json"),
      JSON.stringify({ x: "/uploads/used.jpg", y: "/uploads/shared.jpg" }),
    );
    writeFileSync(join(root, "src/content/b.json"), JSON.stringify({ z: "/uploads/shared.jpg" }));
    expect(run(root).status).toBe(0);
    const before = tree(root);
    const r = run(root, "--list-unreferenced");
    expect(r.status).toBe(0);
    expect(r.stdout).toContain("unreferenced /uploads/unused.jpg");
    expect(r.stdout).not.toContain("/uploads/used.jpg");
    expect(r.stdout).not.toContain("/uploads/shared.jpg");
    expect(r.stdout).toMatch(/1 unreferenced upload/);
    expect(tree(root)).toEqual(before);
    // removing one of two references keeps the shared asset listed as used
    writeFileSync(join(root, "src/content/b.json"), "{}");
    expect(run(root, "--list-unreferenced").stdout).not.toContain("/uploads/shared.jpg");
  });
});

d("processor: measured repository growth (informational)", () => {
  it("reports bytes per replaced 12 MP photo through the real processor", () => {
    const root = fresh();
    save(root, `pic(4032, 3024, 0, 4.0, 3).save(os.path.join(u, "photo.jpg"), "JPEG", quality=95)`);
    const original = statSync(up(root, "photo.jpg")).size;
    expect(run(root).status).toBe(0);
    const processed = statSync(up(root, "photo.jpg")).size;
    const variants = [480, 800, 1280, 1600].map((n) => statSync(up(root, `photo-${n}w.webp`)).size);
    const manifest = ["media-state.json", "image-variants.json"].reduce(
      (n, f) => n + statSync(join(root, "src/lib", f)).size,
      0,
    );
    console.log(
      `[media-measure] 12MP source ${original} B -> processed ${processed} B + variants ${variants.join("/")} B (sum ${variants.reduce((a, b) => a + b, 0)}); manifests ${manifest} B`,
    );
    expect(processed).toBeLessThanOrEqual(1_572_864);
    mkdirSync(join(root, "x"), { recursive: true });
    cpSync(up(root, "photo.jpg"), join(root, "x", "p.jpg"));
  });
});
