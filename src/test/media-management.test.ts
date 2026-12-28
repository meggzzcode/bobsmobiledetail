import { readFileSync, readdirSync } from "node:fs";
import { afterEach, describe, expect, it } from "vitest";
import {
  PLACEMENT_DEFAULTS,
  PLACEMENT_MIN,
  applyPhotoBudget,
  approvedUploads,
  featuredPhotos,
  filterGallery,
  heldUploads,
  isApprovedImage,
  mediaSnapshot,
  photoChecks,
  placementStatuses,
  resolvePlacement,
  business,
} from "@/content";
import {
  TILE_MAX_RATIO,
  TILE_MIN_RATIO,
  type PublishGate,
  imageManifest,
  readPublishGate,
  tileLayout,
} from "@/lib/media";
import { usableVideo } from "@/components/site/ClickToPlayVideo";
import { imageSrcSet } from "@/components/site/Photo";
import type { Comparison, GalleryItem } from "@/content";
import { validateCmsConfig } from "../../scripts/check-cms-config.mjs";

const D = PLACEMENT_DEFAULTS;

describe("PLACEMENT_MIN / resolvePlacement", () => {
  it("has the agreed minimum widths", () => {
    expect(PLACEMENT_MIN).toEqual({
      heroImage: 1200,
      aboutImage: 800,
      partnershipImage: 800,
      meetBobImage: 600,
    });
  });
  it("keeps a wide-enough upload, including exactly the minimum", () => {
    const m = { "/uploads/a.webp": { w: 1200 }, "/uploads/b.webp": { w: 1199 } };
    expect(resolvePlacement("heroImage", "/uploads/a.webp", m, {}, D)).toBe("/uploads/a.webp");
    expect(resolvePlacement("heroImage", "/uploads/b.webp", m, {}, D)).toBe(D.heroImage);
  });
  it("too small: last good photo, then the site sample", () => {
    const m = { "/uploads/tiny.webp": { w: 400 }, "/uploads/prev.webp": { w: 1600 } };
    const lg = { heroImage: "/uploads/prev.webp" };
    expect(resolvePlacement("heroImage", "/uploads/tiny.webp", m, lg, D)).toBe(
      "/uploads/prev.webp",
    );
    expect(resolvePlacement("heroImage", "/uploads/tiny.webp", m, {}, D)).toBe(D.heroImage);
  });
  it("skips a last good photo that is itself too small", () => {
    const m = { "/uploads/tiny.webp": { w: 400 }, "/uploads/prev.webp": { w: 500 } };
    const lg = { aboutImage: "/uploads/prev.webp" };
    expect(resolvePlacement("aboutImage", "/uploads/tiny.webp", m, lg, D)).toBe(D.aboutImage);
  });
  it("passes through unknown-to-manifest, sample and empty values", () => {
    expect(resolvePlacement("heroImage", "/uploads/new.jpg", {}, {}, D)).toBe("/uploads/new.jpg");
    expect(
      resolvePlacement(
        "heroImage",
        "/demo-assets/x.webp",
        { "/demo-assets/x.webp": { w: 10 } },
        {},
        D,
      ),
    ).toBe("/demo-assets/x.webp");
    expect(resolvePlacement("meetBobImage", "", {}, {}, D)).toBe("");
  });
  it("Meet Bob falls back to nothing (omitted), not a sample", () => {
    const m = { "/uploads/me.webp": { w: 300 } };
    expect(resolvePlacement("meetBobImage", "/uploads/me.webp", m, {}, D)).toBe("");
  });
  it("tolerates empty manifests and last-good files", () => {
    expect(resolvePlacement("aboutImage", "/uploads/x.webp", {}, {}, D)).toBe("/uploads/x.webp");
  });
  it("placementStatuses flags too-small choices and reports what visitors see", () => {
    const s = placementStatuses(
      { heroImage: "/uploads/tiny.webp", aboutImage: "/demo-assets/a.webp" },
      { "/uploads/tiny.webp": { w: 300 } },
      {},
    );
    const hero = s.find((x) => x.field === "heroImage");
    expect(hero).toMatchObject({ tooSmall: true, shown: D.heroImage });
    expect(s.find((x) => x.field === "aboutImage")).toMatchObject({ tooSmall: false });
    expect(s.find((x) => x.field === "meetBobImage")).toMatchObject({ chosen: "", shown: "" });
  });
  it("the live business object carries resolved values", () => {
    expect(business.heroImage).toBe(photoChecks.find((c) => c.field === "heroImage")?.shown);
    expect(business.meetBob.image).toBe(photoChecks.find((c) => c.field === "meetBobImage")?.shown);
  });
});

describe("natural tile layout (gallery framing)", () => {
  it("keeps an ordinary iPhone portrait (3:4) and landscape (4:3) uncropped", () => {
    const p = tileLayout({ w: 3024, h: 4032 });
    expect(p).toMatchObject({ framed: false, known: true });
    expect(p.ratio).toBeCloseTo(0.75);
    const l = tileLayout({ w: 4032, h: 3024 });
    expect(l).toMatchObject({ framed: false, known: true });
    expect(l.ratio).toBeCloseTo(4 / 3);
  });
  it("keeps a square as a square", () => {
    expect(tileLayout({ w: 1000, h: 1000 })).toMatchObject({ ratio: 1, framed: false });
  });
  it("clamps only extreme shapes, and frames them (photo contained, no crop)", () => {
    const pano = tileLayout({ w: 6000, h: 1500 }); // 4:1
    expect(pano.ratio).toBeCloseTo(TILE_MAX_RATIO);
    expect(pano.framed).toBe(true);
    const tall = tileLayout({ w: 500, h: 2000 }); // 1:4
    expect(tall.ratio).toBeCloseTo(TILE_MIN_RATIO);
    expect(tall.framed).toBe(true);
    // exactly on the limits is still natural
    expect(tileLayout({ w: 1600, h: 900 }).framed).toBe(false);
    expect(tileLayout({ w: 600, h: 900 }).framed).toBe(false);
  });
  it("uses a default 4:5 cover frame when the size is unknown", () => {
    for (const e of [undefined, { w: 800 }, { w: 0, h: 0 }]) {
      const t = tileLayout(e);
      expect(t).toMatchObject({ ratio: 0.8, framed: false, known: false });
      expect(t.maxWidth).toBeUndefined();
    }
  });
  it("never allows a tiny photo to be shown wider than its own pixels", () => {
    expect(tileLayout({ w: 225, h: 300 }).maxWidth).toBe(225);
  });
});

describe("imageSrcSet", () => {
  afterEach(() => {
    delete imageManifest["/t/a.webp"];
    delete imageManifest["/t/b.jpg"];
    delete imageManifest["/t/c.webp"];
  });
  it("uses every variant, including 1280 and 1600, ascending, plus the original", () => {
    imageManifest["/t/a.webp"] = { w: 2000, h: 1500, v: [1600, 480, 800, 1280] };
    expect(imageSrcSet("/t/a.webp")).toBe(
      "/t/a-480w.webp 480w, /t/a-800w.webp 800w, /t/a-1280w.webp 1280w, /t/a-1600w.webp 1600w, /t/a.webp 2000w",
    );
  });
  it("works for non-webp originals and entries without v or h", () => {
    imageManifest["/t/b.jpg"] = { w: 1000, v: [480] };
    expect(imageSrcSet("/t/b.jpg")).toBe("/t/b-480w.webp 480w, /t/b.jpg 1000w");
    imageManifest["/t/c.webp"] = { w: 900 };
    expect(imageSrcSet("/t/c.webp")).toBe("/t/c.webp 900w");
  });
  it("is undefined for unknown images", () => {
    expect(imageSrcSet("/uploads/unknown.webp")).toBeUndefined();
  });
});

describe("isApprovedImage: held legacy files vs routine uploads vs the publish gate", () => {
  const held = ["/uploads/work/old.webp", "/uploads/logo.webp"];
  const routine = "/uploads/iphone-1.webp";
  const open: PublishGate = { publishable: null, pending: [], rejected: [] };
  const active: PublishGate = {
    publishable: [routine],
    pending: ["/uploads/iphone-2.webp"],
    rejected: [],
  };
  const ev = (src: string, demo: boolean, approved: string[], gate = open, demoShow = true) =>
    isApprovedImage(src, demo, approved, demoShow, held, gate);
  it("site samples and empty paths", () => {
    expect(ev("/demo-assets/a.webp", false, [])).toBe(true);
    expect(ev("", true, [])).toBe(false);
  });
  it("held legacy files stay hidden in production until explicitly released", () => {
    expect(ev("/uploads/work/old.webp", false, [])).toBe(false);
    expect(ev("/uploads/work/old.webp", false, [], active)).toBe(false);
    expect(ev("/uploads/work/old.webp", false, ["/uploads/work/old.webp"])).toBe(true);
    expect(ev("/uploads/logo.webp", false, ["/uploads/work/old.webp"])).toBe(false);
  });
  it("held legacy files show in the private demo only through the demo switch", () => {
    expect(ev("/uploads/work/old.webp", true, [])).toBe(true);
    expect(ev("/uploads/work/old.webp", true, [], open, false)).toBe(false);
  });
  it("a routine owner upload shows with no checkbox and no approval list", () => {
    expect(ev(routine, false, [])).toBe(true);
    expect(ev(routine, true, [], open, false)).toBe(true);
  });
  it("gate active: only processed (publishable) routine uploads show; pending ones are hidden", () => {
    expect(ev(routine, false, [], active)).toBe(true);
    expect(ev("/uploads/iphone-2.webp", false, [], active)).toBe(false);
    expect(ev("/uploads/never-seen.webp", true, [], active)).toBe(false);
  });
  it("gate inactive (file absent or publishable null): nothing extra is filtered", () => {
    expect(ev("/uploads/iphone-2.webp", false, [], readPublishGate(undefined))).toBe(true);
    expect(ev("/uploads/iphone-2.webp", false, [], readPublishGate({ publishable: null }))).toBe(
      true,
    );
  });
  it("the gate loader tolerates garbage", () => {
    expect(readPublishGate("x")).toEqual({ publishable: null, pending: [], rejected: [] });
    expect(
      readPublishGate({
        publishable: ["/a", 3],
        pending: "no",
        rejected: [{ path: "/p" }, { path: "/q", reason: "r" }],
      }),
    ).toEqual({ publishable: ["/a"], pending: [], rejected: [{ path: "/q", reason: "r" }] });
  });
});

describe("held legacy assets are never released as a side effect", () => {
  const onDisk = (dir: string): string[] =>
    readdirSync(`public${dir}`, { withFileTypes: true }).flatMap((e) =>
      e.isDirectory() ? onDisk(`${dir}/${e.name}`) : [`${dir}/${e.name}`],
    );
  it("every existing /uploads file at the time of the change is held", () => {
    expect(onDisk("/uploads").filter((f) => !heldUploads.includes(f))).toEqual([]);
    expect(heldUploads).toContain("/uploads/bobs-mobile-detail-logo.webp");
  });
  it("the shipped approval list releases only the logo; every other held file stays hidden in production", () => {
    // The logo is approved so it shows at the top of every page. Nothing else may be released as a side effect.
    expect(approvedUploads).toEqual(["/uploads/bobs-mobile-detail-logo.webp"]);
    const everything = { publishable: [...heldUploads], pending: [], rejected: [] };
    for (const f of heldUploads.filter((x) => !approvedUploads.includes(x)))
      for (const gate of [{ publishable: null, pending: [], rejected: [] }, everything])
        expect(isApprovedImage(f, false, approvedUploads, true, heldUploads, gate)).toBe(false);
  });
});

describe("limits: 12 photos (pairs count twice), 2 videos, 3 featured", () => {
  const g = (n: number, o: Partial<GalleryItem> = {}): GalleryItem => ({
    image: `/demo-assets/p${n}.webp`,
    alt: "a",
    caption: "c",
    category: "interiors",
    service: "",
    featured: false,
    visible: true,
    illustrative: false,
    ...o,
  });
  const pair = (n: number): Comparison => ({
    title: "t",
    before: `/demo-assets/b${n}.webp`,
    beforeAlt: "b",
    after: `/demo-assets/a${n}.webp`,
    afterAlt: "a",
    service: "",
    visible: true,
    illustrative: false,
    verified: true,
  });
  const many = (k: number) => Array.from({ length: k }, (_, i) => g(i));
  it("shows 12 photos and withholds the 13th without deleting or crashing", () => {
    const b = applyPhotoBudget(many(13), []);
    expect(b.gallery).toHaveLength(12);
    expect(b.used).toBe(12);
    expect(b.withheldPhotos).toBe(1);
    expect(b.gallery.map((x) => x.image)).toEqual(many(12).map((x) => x.image)); // in order
  });
  it("counts both photos of a pair toward the 12", () => {
    const b = applyPhotoBudget(many(10), [pair(1), pair(2)]);
    expect(b.gallery).toHaveLength(10);
    expect(b.comparisons).toHaveLength(1);
    expect(b.used).toBe(12);
    expect(b.withheldPairs).toBe(1);
    expect(applyPhotoBudget(many(11), [pair(1)]).withheldPairs).toBe(1);
    expect(applyPhotoBudget(many(8), [pair(1), pair(2)])).toMatchObject({
      used: 12,
      withheldPairs: 0,
    });
  });
  it("pairs that can never be shown do not use up the budget", () => {
    const hiddenPair = { ...pair(9), verified: false };
    expect(applyPhotoBudget(many(12), [hiddenPair]).withheldPairs).toBe(0);
  });
  it("shows at most 2 videos (the first two valid); the other photos stay", () => {
    const items = many(5).map((x, i) => ({ ...x, video: `/uploads/v${i}.mp4` }));
    const out = filterGallery(items, 12, () => true);
    expect(out.map((x) => x.video)).toEqual(["/uploads/v0.mp4", "/uploads/v1.mp4", "", "", ""]);
    expect(out).toHaveLength(5);
    // an invalid clip does not use up a slot
    const out2 = filterGallery(items, 12, (v) => v !== "/uploads/v0.mp4");
    expect(out2.map((x) => x.video)).toEqual([
      "/uploads/v0.mp4",
      "/uploads/v1.mp4",
      "/uploads/v2.mp4",
      "",
      "",
    ]);
  });
  it("featured on Home is capped at 3", () => {
    const items = many(6).map((x) => ({ ...x, featured: true }));
    expect(featuredPhotos(items)).toHaveLength(3);
    expect(featuredPhotos(many(6))).toHaveLength(0);
  });
  it("snapshot reports capacity, withheld photos and pending preparation", () => {
    const snap = mediaSnapshot(
      many(14),
      [],
      [],
      {
        publishable: null,
        pending: ["/demo-assets/p1.webp", "/uploads/unused.webp"],
        rejected: [],
      },
      [],
    );
    expect(snap).toMatchObject({ used: 12, withheldPhotos: 2, cap: 12 });
    expect(snap.pending).toEqual(["/demo-assets/p1.webp"]);
  });
});

describe("usableVideo", () => {
  const m = { "/uploads/c.mp4": { poster: "/uploads/c-poster.webp" } };
  it("needs a manifest entry, approval and no rejection", () => {
    expect(usableVideo("/uploads/c.mp4", m, [], () => true)).toBeTruthy();
    expect(usableVideo("/uploads/c.mp4", {}, [], () => true)).toBeUndefined();
    expect(usableVideo("/uploads/c.mp4", m, [], () => false)).toBeUndefined();
    expect(
      usableVideo(
        "/uploads/c.mp4",
        m,
        [{ path: "/uploads/c.mp4", reason: "Too long." }],
        () => true,
      ),
    ).toBeUndefined();
    expect(usableVideo("", m, [], () => true)).toBeUndefined();
    expect(usableVideo(undefined, m, [], () => true)).toBeUndefined();
  });
});

describe("CMS configuration", () => {
  const r = validateCmsConfig(readFileSync(".pages.yml", "utf8"), (p: string) =>
    JSON.parse(readFileSync(p, "utf8")),
  );
  it("still validates and offers phone photo and video types", () => {
    expect(r.errors).toEqual([]);
    for (const ext of ["heic", "heif", "mp4", "mov", "m4v", "webm"])
      expect(r.config.media.extensions).toContain(ext);
  });
  it("has no permission boxes anywhere, and caps list sizes where the CMS supports it", () => {
    const text = readFileSync(".pages.yml", "utf8");
    expect(text).not.toMatch(/ownerConfirmed|photosConfirmed/);
    const entry = (file: string) =>
      r.config.content.find((c: { path?: string }) => c.path === file);
    const items = (file: string) =>
      (entry(file).fields as { name: string; list?: { max?: number } }[]).find(
        (x) => x.name === "items",
      )!;
    expect(items("src/content/gallery.json").list?.max).toBe(12);
    expect(items("src/content/comparisons.json").list?.max).toBe(6);
    const fields = (
      entry("src/content/gallery.json").fields as { name: string; fields?: { name: string }[] }[]
    ).find((x) => x.name === "items")!.fields!;
    expect(fields.map((x) => x.name)).toContain("video");
  });
});
