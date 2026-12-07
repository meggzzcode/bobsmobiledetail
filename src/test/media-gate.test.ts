// @vitest-environment node
import { spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterAll, describe, expect, it, vi } from "vitest";

import {
  computeGate,
  filterOutput,
  listedDerivatives,
  readManifests,
} from "../../scripts/publish-gate.mjs";
import { scanMedia, scanPublicOutput } from "../../scripts/scan-public-output.mjs";
import { HAS_PIL, PIC_PY, REPO, newRoot, py, run, sha, up } from "./media-helpers";

vi.setConfig({ testTimeout: 180_000, hookTimeout: 120_000 });
const d = HAS_PIL ? describe : describe.skip;
const roots: string[] = [];
const fresh = () => {
  const r = newRoot("media-gate-");
  roots.push(r);
  return r;
};
afterAll(() => roots.forEach((r) => rmSync(r, { recursive: true, force: true })));

const GPS_JPEG = `
ex = Image.Exif(); ex[0x010F] = "Apple"
g = ex.get_ifd(0x8825); g[1] = "N"; g[2] = (37.0, 46.0, 29.0); g[3] = "W"; g[4] = (122.0, 25.0, 9.0)
`;
function make(root: string, code: string) {
  py(
    `${PIC_PY}\nimport os\nu = ${JSON.stringify(join(root, "public", "uploads"))}\n${GPS_JPEG}\n${code}`,
  );
}
const noPack = join(REPO, "does-not-exist-pack.json");

/** A project with one processed photo, then the owner's later uploads in every kind of state. */
function scenario() {
  const root = fresh();
  make(root, `pic(2400, 1600).save(os.path.join(u, "good.jpg"), "JPEG", quality=92, exif=ex)`);
  expect(run(root).status).toBe(0);
  // later uploads the processor has NOT seen (the CMS commit before the Action finishes)
  make(
    root,
    `
pic(3000, 2000, 5).save(os.path.join(u, "fresh-original.jpg"), "JPEG", quality=95, exif=ex)
pic(2000, 1300, 9).save(os.path.join(u, "good.png"), "PNG")
`,
  );
  return root;
}

d("publish gate: classification", () => {
  it("classifies processed / pending / rejected / static files", () => {
    const root = scenario();
    // processed png, a corrupt file, unsupported file, svg, bad svg, raw heic/mov waiting for conversion
    expect(run(root).status).toBe(0);
    // add after the processor ran, so they are all unprocessed or rejected-by-report
    make(
      root,
      `pic(2100, 1400, 11).save(os.path.join(u, "late.jpg"), "JPEG", quality=95, exif=ex)`,
    );
    writeFileSync(up(root, "broken.jpg"), "not a jpeg");
    writeFileSync(up(root, "menu.pdf"), "%PDF-1.4");
    writeFileSync(
      up(root, "logo.svg"),
      '<svg xmlns="http://www.w3.org/2000/svg"><rect width="4" height="4"/></svg>',
    );
    writeFileSync(
      up(root, "evil.svg"),
      '<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>',
    );
    writeFileSync(up(root, "IMG_9.HEIC"), "raw heic bytes");
    writeFileSync(up(root, "clip.mov"), "raw mov bytes");
    writeFileSync(up(root, ".gitkeep"), "");
    expect(run(root).status).toBe(0); // processes late.jpg, rejects broken/pdf
    writeFileSync(up(root, "IMG_9.HEIC"), "raw heic bytes, new upload"); // new bytes: judged afresh, unprocessed
    writeFileSync(up(root, "clip.mov"), "raw mov bytes, new upload");
    make(
      root,
      `pic(2100, 1400, 12).save(os.path.join(u, "newer.jpg"), "JPEG", quality=95, exif=ex)`,
    );

    const gate = computeGate({ root });
    expect(gate.publishable).toEqual(
      [
        "/uploads/fresh-original.jpg",
        "/uploads/good.jpg",
        "/uploads/good.png",
        "/uploads/late.jpg",
        "/uploads/logo.svg",
      ].sort(),
    );
    // processed by the second run above; only newer.jpg, heic and mov are unprocessed
    expect(gate.pending).toEqual([
      "/uploads/IMG_9.HEIC",
      "/uploads/clip.mov",
      "/uploads/newer.jpg",
    ]);
    expect(gate.rejected.map((r) => r.path)).toEqual([
      "/uploads/broken.jpg",
      "/uploads/evil.svg",
      "/uploads/menu.pdf",
    ]);
    for (const r of gate.rejected) expect(r.reason.length).toBeGreaterThan(10);
    expect(gate.publishable).not.toContain("/uploads/.gitkeep");
  });

  it("an unprocessed original and a replaced file are pending; a missing variant makes a file pending", () => {
    const root = scenario(); // fresh-original.jpg and good.png never processed
    let gate = computeGate({ root });
    expect(gate.publishable).toEqual(["/uploads/good.jpg"]);
    expect(gate.pending).toEqual(["/uploads/fresh-original.jpg", "/uploads/good.png"]);
    expect(run(root).status).toBe(0);
    gate = computeGate({ root });
    expect(gate.pending).toEqual([]);
    expect(gate.publishable).toHaveLength(3);
    // owner replaces good.jpg with a new original under the same name: hash no longer matches
    make(
      root,
      `pic(2400, 1600, 77).save(os.path.join(u, "good.jpg"), "JPEG", quality=95, exif=ex)`,
    );
    expect(computeGate({ root }).pending).toEqual(["/uploads/good.jpg"]);
    expect(run(root).status).toBe(0);
    // a processed file whose derivative vanished is not published until the processor restores it
    rmSync(up(root, "good-480w.webp"));
    expect(computeGate({ root }).pending).toContain("/uploads/good.jpg");
    expect(run(root).status).toBe(0);
    expect(computeGate({ root }).pending).toEqual([]);
  });

  it("CLI writes the gitignored generated file with the documented shape", () => {
    const root = scenario();
    mkdirSync(join(root, "src/lib"), { recursive: true });
    const r = spawnSync("node", [join(REPO, "scripts/publish-gate.mjs"), "--root", root], {
      encoding: "utf8",
    });
    expect(r.status, r.stderr).toBe(0);
    const g = JSON.parse(
      readFileSync(join(root, "src/lib/media-publishable.generated.json"), "utf8"),
    );
    expect(Object.keys(g).sort()).toEqual(["generatedAt", "pending", "publishable", "rejected"]);
    expect(Array.isArray(g.publishable)).toBe(true);
    expect(new Date(g.generatedAt).toString()).not.toBe("Invalid Date");
    const ignored = spawnSync("git", ["check-ignore", "src/lib/media-publishable.generated.json"], {
      cwd: REPO,
      encoding: "utf8",
    });
    expect(ignored.status).toBe(0);
  });
});

d("publish gate: build output filtering and the public-output scan", () => {
  /** Build a fake .output/public from the project's public/ folder, as Vite would copy it. */
  function fakeOutput(root: string) {
    const out = join(root, "out");
    cpSync(join(root, "public"), out, { recursive: true });
    return out;
  }

  it("removes originals, pending, rejected, heic/mov and stray files, keeps processed files, derivatives and svg", () => {
    const root = scenario();
    expect(run(root).status).toBe(0);
    make(
      root,
      `pic(2100, 1400, 12).save(os.path.join(u, "newer.jpg"), "JPEG", quality=95, exif=ex)`,
    ); // raw original
    writeFileSync(up(root, "menu.pdf"), "%PDF");
    writeFileSync(up(root, "IMG_9.HEIC"), "raw");
    writeFileSync(up(root, "clip.MOV"), "raw");
    writeFileSync(up(root, "logo.svg"), '<svg xmlns="http://www.w3.org/2000/svg"/>');
    writeFileSync(up(root, ".DS_Store"), "x");
    expect(run(root).status).toBe(0);
    writeFileSync(up(root, "stray-480w.webp"), "a derivative nothing lists");
    // simulate a copy made BEFORE processing finished: output still holds the raw newer.jpg
    const gate = computeGate({ root });
    const out = fakeOutput(root);
    writeFileSync(join(out, "uploads", "good.jpg"), readFileSync(up(root, "newer.jpg"))); // wrong bytes under a good name
    expect(scanMedia({ dir: out, root }).length).toBeGreaterThan(0);

    const res = filterOutput({ outDir: out, gate, root });
    const removed = res.removed.map((r) => r.path).sort();
    expect(removed).toEqual(
      [
        "/uploads/.DS_Store",
        "/uploads/IMG_9.HEIC",
        "/uploads/clip.MOV",
        "/uploads/good.jpg",
        "/uploads/menu.pdf",
        "/uploads/stray-480w.webp",
      ].sort(),
    );
    expect(existsSync(join(out, "uploads", "good-480w.webp"))).toBe(true); // manifest-listed derivative
    expect(existsSync(join(out, "uploads", "logo.svg"))).toBe(true);
    expect(existsSync(join(out, "uploads", "good.png"))).toBe(true);
    expect(scanMedia({ dir: out, root })).toEqual([]);
    // every remaining raster/video upload is byte-identical to the processor's record
    const m = readManifests(root);
    for (const p of gate.publishable.filter((x) => m.state[x] && existsSync(join(out, x.slice(1)))))
      expect(sha(join(out, p.slice(1)))).toBe(m.state[p]);
    expect(listedDerivatives(m, gate.publishable).size).toBeGreaterThan(0);
  });

  it("filterOutput refuses to run without an active gate", () => {
    expect(() => filterOutput({ outDir: "x", gate: { publishable: null } as never })).toThrow(
      /not active/,
    );
  });

  it("scan fails on a planted GPS JPEG, a raw .heic and a stray original; passes when clean", () => {
    const root = scenario();
    expect(run(root).status).toBe(0);
    const out = fakeOutput(root);
    expect(scanMedia({ dir: out, root })).toEqual([]);
    expect(scanPublicOutput({ dir: out, packPath: noPack, root })).toEqual([]);

    // 1. a GPS JPEG in uploads (also not the processed output)
    make(root, `pic(800, 600).save(os.path.join(u, "gps.jpg"), "JPEG", quality=90, exif=ex)`);
    cpSync(up(root, "gps.jpg"), join(out, "uploads", "gps.jpg"));
    // 2. a GPS JPEG outside uploads is caught too (metadata rule applies everywhere)
    mkdirSync(join(out, "demo-assets"), { recursive: true });
    cpSync(up(root, "gps.jpg"), join(out, "demo-assets", "sample.jpg"));
    // 3. raw heic and mov
    writeFileSync(join(out, "uploads", "IMG_1.HEIC"), "heic");
    writeFileSync(join(out, "uploads", "IMG_2.mov"), "mov");
    // 4. a stray original: a copy of the processed photo with one changed byte
    const b = readFileSync(up(root, "good.jpg"));
    b[b.length - 20] = (b[b.length - 20] ?? 0) ^ 0xff;
    writeFileSync(join(out, "uploads", "stray.jpg"), b);
    rmSync(up(root, "gps.jpg"));

    const f = scanMedia({ dir: out, root });
    const rules = (file: string) =>
      f
        .filter((x) => x.file === file)
        .map((x) => x.rule)
        .join(" | ");
    expect(rules("uploads/gps.jpg")).toMatch(/GPS location/);
    expect(rules("uploads/gps.jpg")).toMatch(/EXIF metadata/);
    expect(rules("uploads/gps.jpg")).toMatch(/not the processed output/);
    expect(rules("demo-assets/sample.jpg")).toMatch(/GPS location/);
    expect(rules("uploads/IMG_1.HEIC")).toMatch(/must not be published/);
    expect(rules("uploads/IMG_2.mov")).toMatch(/must not be published/);
    expect(rules("uploads/stray.jpg")).toMatch(/not the processed output/);
    // and the combined scan used by `npm run check:public-output` reports them too
    expect(scanPublicOutput({ dir: out, packPath: noPack, root }).length).toBe(f.length);
    const cli = spawnSync("node", [join(REPO, "scripts/scan-public-output.mjs"), out, noPack], {
      cwd: REPO,
      encoding: "utf8",
    });
    expect(cli.status).toBe(1); // (CLI reads manifests from the repo cwd: stray/unlisted uploads fail there too)
  });

  it("scan enforces per-type size caps and finds XMP geo data in PNG and WebP", () => {
    const root = fresh();
    make(root, `pic(300, 200).save(os.path.join(u, "a.jpg"), "JPEG", quality=90)`);
    expect(run(root).status).toBe(0);
    const out = fakeOutput(root);
    expect(scanMedia({ dir: out, root })).toEqual([]);
    // oversize: a processed-looking photo bigger than the cap (state hash recorded so only the cap rule fires)
    const big = Buffer.concat([readFileSync(up(root, "a.jpg")), Buffer.alloc(1_700_000)]);
    writeFileSync(join(out, "uploads", "a.jpg"), big);
    const st = JSON.parse(readFileSync(join(root, "src/lib/media-state.json"), "utf8"));
    st["/uploads/a.jpg"] = sha(join(out, "uploads", "a.jpg"));
    writeFileSync(join(root, "src/lib/media-state.json"), JSON.stringify(st));
    expect(
      scanMedia({ dir: out, root })
        .map((x) => x.rule)
        .join(),
    ).toMatch(/over the public size cap/);
    py(`${PIC_PY}
xmp = b'<x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#"><rdf:Description xmlns:exif="http://ns.adobe.com/exif/1.0/" exif:GPSLatitude="1"/></rdf:RDF></x:xmpmeta>'
im = pic(200, 100)
im.save(${JSON.stringify(join(out, "x.webp"))}, "WEBP", xmp=xmp)
ex = Image.Exif(); ex[0x010F] = "Apple"
im.save(${JSON.stringify(join(out, "x.png"))}, "PNG", exif=ex)
`);
    const f = scanMedia({ dir: out, root });
    expect(f.find((x) => x.file === "x.webp")?.rule).toMatch(/XMP geo location/);
    expect(f.find((x) => x.file === "x.png")?.rule).toMatch(/EXIF metadata/);
  });
});
