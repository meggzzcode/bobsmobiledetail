// @vitest-environment node
import { describe, expect, it } from "vitest";
import { deferHydration } from "../../scripts/lib/defer-hydration.mjs";

const PAGE =
  '<!DOCTYPE html><html><head><link rel="stylesheet" href="/assets/s.css"/>' +
  '<link rel="modulepreload" href="/assets/index-A.js"/>' +
  '<link rel="modulepreload" href="/assets/react-B.js"/>' +
  '<link rel="modulepreload" href="/assets/link-C.js"/></head>' +
  '<body><img src="/h.webp" fetchPriority="high"/><script>window.$_TSR={}</script>' +
  '<script type="module" async="" src="/assets/index-A.js"></script></body></html>';

describe("deferHydration (post-build performance transform)", () => {
  it("moves the entry script and the modulepreload links into one loader that runs after the hero paints", () => {
    const out = deferHydration(PAGE);
    expect(out).not.toContain('<link rel="modulepreload"');
    expect(out).not.toContain('<script type="module" async=""');
    // Same files, listed once each; the entry is not preloaded twice.
    expect(out).toContain('E="/assets/index-A.js"');
    expect(out).toContain('M=["/assets/react-B.js","/assets/link-C.js"]');
    expect(out).toContain('img[fetchpriority="high"]');
    expect(out).toContain("requestAnimationFrame");
    // Failsafes: input and a timer start the scripts without the image.
    expect(out).toContain("setTimeout(go,4000)");
    expect(out).toContain('"pointerdown","keydown","touchstart","scroll"');
    // The stylesheet and the inline bootstrap are untouched.
    expect(out).toContain('<link rel="stylesheet" href="/assets/s.css"/>');
    expect(out).toContain("window.$_TSR={}");
  });

  it("leaves a page with no entry script unchanged and is idempotent", () => {
    const plain = "<!doctype html><html><body><p>offline</p></body></html>";
    expect(deferHydration(plain)).toBe(plain);
    const once = deferHydration(PAGE);
    expect(deferHydration(once)).toBe(once);
  });

  it("produces a loader that is valid JavaScript", () => {
    const out = deferHydration(PAGE);
    const src = /<script>(\(function\(\)\{var E=[\s\S]*?\}\)\(\))<\/script>/.exec(out)?.[1];
    expect(src).toBeTruthy();
    expect(() => new Function(src as string)).not.toThrow();
  });
});

describe("pages with forms keep immediate hydration", () => {
  it("finalize-static never defers the quote, partnership-inquiry or community pages", async () => {
    const { readFileSync } = await import("node:fs");
    const src = readFileSync("scripts/finalize-static.mjs", "utf8");
    expect(src).toMatch(
      /interactive\s*=\s*\(x\)\s*=>\s*x\.startsWith\("\/book"\)\s*\|\|\s*x\.startsWith\("\/returning-customer"\)\s*\|\|\s*x\.startsWith\("\/my-plan"\)\s*\|\|\s*x\.startsWith\("\/my-visit"\)\s*\|\|\s*x\.startsWith\("\/add-photos"\)\s*\|\|\s*x\.startsWith\("\/partnerships"\)\s*\|\|\s*isCommunityPage\(x\)/,
    );
    expect(src).toContain("!interactive(x)");
  });
});
