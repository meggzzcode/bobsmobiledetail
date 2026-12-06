import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it } from "vitest";
import {
  PLACEMENT_DEFAULTS,
  PLACEMENT_MIN,
  confirmedPaths,
  gallery,
  gallerySummary,
  isApprovedImage,
  photoChecks,
  placementStatuses,
  resolvePlacement,
  business,
} from "@/content";
import { imageManifest, parseRatio, smartFitMode } from "@/lib/media";
import { usableVideo } from "@/components/site/ClickToPlayVideo";
import { imageSrcSet } from "@/components/site/Photo";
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

describe("smart framing decision", () => {
  const portrait = { w: 3024, h: 4032 };
  const landscape = { w: 4032, h: 3024 };
  const square = { w: 1000, h: 1000 };
  const wide = { w: 3000, h: 1000 };
  it("parses ratios", () => {
    expect(parseRatio("4 / 5")).toBeCloseTo(0.8);
    expect(parseRatio("16/10")).toBeCloseTo(1.6);
    expect(parseRatio("1.5")).toBeCloseTo(1.5);
    expect(parseRatio("")).toBeUndefined();
    expect(parseRatio("auto")).toBeUndefined();
  });
  it("covers when shapes are within about 25%", () => {
    expect(smartFitMode(portrait, "4 / 5")).toBe("cover"); // 0.75 vs 0.8
    expect(smartFitMode(square, "4 / 5")).toBe("cover"); // 1 vs 0.8 is exactly 25%
    expect(smartFitMode(landscape, "3 / 2")).toBe("cover");
  });
  it("shows the whole photo when far apart", () => {
    expect(smartFitMode(landscape, "4 / 5")).toBe("contain");
    expect(smartFitMode(portrait, "16 / 10")).toBe("contain");
    expect(smartFitMode(wide, "1 / 1")).toBe("contain");
    expect(smartFitMode(wide, "4 / 5")).toBe("contain");
    expect(smartFitMode(square, "16 / 9")).toBe("contain");
  });
  it("falls back to cover when dimensions or frame are unknown", () => {
    expect(smartFitMode(undefined, "4 / 5")).toBe("cover");
    expect(smartFitMode({ w: 800 }, "4 / 5")).toBe("cover");
    expect(smartFitMode(landscape, "")).toBe("cover");
    expect(smartFitMode(landscape, undefined)).toBe("cover");
  });
  it("honours forced frames", () => {
    expect(smartFitMode(undefined, "contain")).toBe("contain");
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

describe("isApprovedImage: owner confirmation", () => {
  const p = "/uploads/work/x.webp";
  it("keeps the old four-argument behaviour", () => {
    expect(isApprovedImage(p, false, [], false, [])).toBe(false);
    expect(isApprovedImage(p, false, [p], false, [])).toBe(true);
    expect(isApprovedImage(p, true, [], true, [])).toBe(true);
    expect(isApprovedImage(p, true, [], false, [])).toBe(false);
    expect(isApprovedImage("/demo-assets/a.webp", false, [], false, [])).toBe(true);
    expect(isApprovedImage("", true, [], true, [])).toBe(false);
  });
  it("approves an owner-confirmed upload on the live site", () => {
    expect(isApprovedImage(p, false, [], false, [p])).toBe(true);
  });
  it("leaves an unconfirmed, unlisted upload hidden on the live site", () => {
    expect(isApprovedImage(p, false, [], false, ["/uploads/other.webp"])).toBe(false);
  });
  it("never confirms demo-only visibility on a live build", () => {
    expect(isApprovedImage(p, false, [], true, [])).toBe(false);
  });
});

describe("confirmedPaths", () => {
  it("collects only ticked items, both photos of a pair, and a ticked video", () => {
    const out = confirmedPaths(
      [
        { image: "/uploads/a.webp", video: "/uploads/a.mp4", ownerConfirmed: true },
        { image: "/uploads/b.webp", ownerConfirmed: false },
        { image: "/uploads/c.webp" },
      ],
      [{ before: "/uploads/p1.webp", after: "/uploads/p2.webp", ownerConfirmed: true }],
      { heroImage: "/uploads/h.webp", photosConfirmed: false },
    );
    expect(out.sort()).toEqual(
      ["/uploads/a.mp4", "/uploads/a.webp", "/uploads/p1.webp", "/uploads/p2.webp"].sort(),
    );
  });
  it("photosConfirmed confirms the four placement photos and their last good fallbacks", () => {
    const out = confirmedPaths(
      [],
      [],
      { heroImage: "/uploads/h.webp", photosConfirmed: true },
      {
        heroImage: "/uploads/old.webp",
      },
    );
    expect(out.sort()).toEqual(["/uploads/h.webp", "/uploads/old.webp"]);
  });
});

describe("shipped content is not auto-confirmed", () => {
  const read = (f: string) => JSON.parse(readFileSync(`src/content/${f}`, "utf8"));
  it("no gallery or comparison item is ticked and photosConfirmed is off", () => {
    expect(
      read("gallery.json").items.some((i: { ownerConfirmed?: boolean }) => i.ownerConfirmed),
    ).toBe(false);
    expect(
      read("comparisons.json").items.some((i: { ownerConfirmed?: boolean }) => i.ownerConfirmed),
    ).toBe(false);
    expect(read("photos.json").photosConfirmed).toBe(false);
  });
  it("gallerySummary counts what the live site publishes versus what waits", () => {
    const items = [
      { image: "/uploads/a.webp", visible: true },
      { image: "/uploads/a.webp", visible: true },
      { image: "/uploads/b.webp", visible: true },
      { image: "/uploads/c.webp", visible: false },
      { image: "/demo-assets/d.webp", visible: true },
    ];
    expect(gallerySummary(items, (s) => s !== "/uploads/b.webp")).toEqual({
      published: 2,
      waiting: 1,
    });
    expect(gallerySummary([])).toEqual({ published: 0, waiting: 0 });
    expect(gallery.length).toBeGreaterThanOrEqual(0);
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
  it("has the permission box on gallery items, comparison items and photos", () => {
    const names = (file: string) => {
      const e = r.config.content.find((c: { path?: string }) => c.path === file);
      const f = e.fields as { name: string; fields?: { name: string }[] }[];
      return [
        ...f.map((x) => x.name),
        ...(f.find((x) => x.name === "items")?.fields ?? []).map((x) => x.name),
      ];
    };
    expect(names("src/content/gallery.json")).toEqual(
      expect.arrayContaining(["ownerConfirmed", "video"]),
    );
    expect(names("src/content/comparisons.json")).toContain("ownerConfirmed");
    expect(names("src/content/photos.json")).toContain("photosConfirmed");
  });
});
