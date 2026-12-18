import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

/**
 * WCAG 2.x contrast guard for the design tokens in src/styles.css.
 * Re-skinning the site means changing the palette block; this test fails if a token pair that the
 * interface uses for text (4.5:1), large text or UI parts (3:1) drops below the threshold.
 */
const css = readFileSync("src/styles.css", "utf8");
const root = css.slice(css.indexOf(":root {"), css.indexOf(".dark {"));
const tokens: Record<string, string> = {};
for (const m of root.matchAll(/--([a-z0-9-]+):\s*(#[0-9a-fA-F]{6})\s*;/g)) {
  tokens[m[1]!] = m[2]!;
}

function rgb(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
function lum(hex: string): number {
  const [r, g, b] = rgb(hex).map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
function ratio(a: string, b: string): number {
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
}
/** Foreground colour at `alpha` laid over `bg` (e.g. text-slate/80). */
function over(fg: string, bg: string, alpha: number): string {
  const f = rgb(fg);
  const b = rgb(bg);
  const mix = f.map((v, i) => Math.round(v * alpha + b[i]! * (1 - alpha)));
  return "#" + mix.map((v) => v.toString(16).padStart(2, "0")).join("");
}
const t = (name: string): string => {
  const v = tokens[name];
  if (!v) throw new Error(`token --${name} is not a plain hex value in :root`);
  return v;
};
const WHITE = "#ffffff";

describe("palette tokens exist as plain hex values", () => {
  it.each([
    "ink",
    "ink-2",
    "surface",
    "paper",
    "warm",
    "stone",
    "teal",
    "teal-deep",
    "pink",
    "mist",
    "slate",
    "muted-ink",
  ])("--%s", (name) => {
    expect(tokens[name]).toMatch(/^#[0-9a-f]{6}$/i);
  });
});

// [foreground, background, minimum, why]
const TEXT: [string, string, number, string][] = [
  ["ink", "paper", 4.5, "headings on ivory"],
  ["ink", "stone", 4.5, "headings on stone"],
  ["slate", "paper", 4.5, "body on ivory"],
  ["slate", "stone", 4.5, "body on stone"],
  ["muted-ink", "paper", 4.5, "secondary text on ivory"],
  ["muted-ink", "stone", 4.5, "secondary text on stone"],
  ["muted-ink", "warm", 4.5, "secondary text on the warm Meet Bob / testimonial surface"],
  ["ink", "warm", 4.5, "headings on the warm surface"],
  ["teal-deep", "warm", 4.5, "links and eyebrows on the warm surface"],
  ["teal-deep", "paper", 4.5, "links and eyebrows on ivory"],
  ["teal-deep", "stone", 4.5, "links and eyebrows on stone"],
  ["paper", "teal-deep", 4.5, "primary button text / text on the teal band"],
  ["ink", "teal", 4.5, "bright-teal button text"],
  ["teal", "ink", 4.5, "links and eyebrows on charcoal"],
  ["teal", "ink-2", 4.5, "links on the footer"],
  ["mist", "ink", 4.5, "secondary text on charcoal"],
  ["mist", "ink-2", 4.5, "secondary text on the footer"],
  ["mist", "surface", 4.5, "secondary text on raised charcoal"],
  ["paper", "ink", 4.5, "primary text on charcoal"],
  ["paper", "ink-2", 4.5, "primary text on the footer"],
  ["ink", "paper", 4.5, "outline and quiet button text"],
  ["pink", "ink", 4.5, "magenta detail on charcoal (never important text)"],
];

describe("text pairs meet WCAG AA (4.5:1)", () => {
  it.each(TEXT)("%s on %s >= %s (%s)", (fg, bg, min) => {
    expect(ratio(t(fg), t(bg))).toBeGreaterThanOrEqual(min);
  });
  it("white on deep teal, pure white on charcoal and the demo notice", () => {
    expect(ratio(WHITE, t("teal-deep"))).toBeGreaterThanOrEqual(4.5);
    expect(ratio(WHITE, t("ink"))).toBeGreaterThanOrEqual(4.5);
    expect(ratio(WHITE, t("pink-deep"))).toBeGreaterThanOrEqual(4.5);
  });
  it("translucent text still used by older pages (slate/70-/80, white/90 on teal)", () => {
    for (const a of [0.7, 0.75, 0.8]) {
      expect(ratio(over(t("slate"), t("paper"), a), t("paper"))).toBeGreaterThanOrEqual(4.5);
      expect(ratio(over(t("slate"), WHITE, a), WHITE)).toBeGreaterThanOrEqual(4.5);
    }
    expect(ratio(over(WHITE, t("teal-deep"), 0.9), t("teal-deep"))).toBeGreaterThanOrEqual(4.5);
  });
});

describe("large text and UI parts meet 3:1", () => {
  it("magenta on charcoal (logo rule, decorative detail)", () => {
    expect(ratio(t("pink"), t("ink"))).toBeGreaterThanOrEqual(3);
  });
  it("focus ring is visible on every surface", () => {
    // light surfaces: deep-teal ring; dark surfaces: bright-teal ring, ivory halo; teal band: ivory ring
    for (const bg of ["paper", "warm", "stone"]) {
      expect(ratio(t("teal-deep"), t(bg))).toBeGreaterThanOrEqual(3);
    }
    expect(ratio(WHITE, t("teal-deep"))).toBeGreaterThanOrEqual(3);
    for (const bg of ["ink", "ink-2", "surface"]) {
      expect(ratio(t("teal"), t(bg))).toBeGreaterThanOrEqual(3);
      expect(ratio(t("paper"), t(bg))).toBeGreaterThanOrEqual(3); // halo outside the ring on photos
    }
    expect(ratio(t("paper"), t("teal-deep"))).toBeGreaterThanOrEqual(3);
  });
  it("form field border and divider-strength borders on ivory", () => {
    const input = /--input:\s*(#[0-9a-fA-F]{6})/.exec(root)?.[1];
    expect(input).toBeTruthy();
    expect(ratio(input!, t("paper"))).toBeGreaterThanOrEqual(3);
    expect(ratio(input!, WHITE)).toBeGreaterThanOrEqual(3);
  });
});

describe("motion safety CSS", () => {
  it("disables decorative motion under prefers-reduced-motion", () => {
    const block = css.slice(css.indexOf("@media (prefers-reduced-motion: reduce)"));
    expect(block).toContain(".reveal[data-reveal]");
    expect(block).toContain("opacity: 1 !important");
    expect(block).toContain("transform: none !important");
    expect(block).toContain(".hero-settle");
    expect(block).toContain("animation: none !important");
    expect(block).toContain("transition-delay: 0ms !important");
  });
  it("content is only hidden by an attribute that script sets after hydration", () => {
    // No unconditional opacity:0 on .reveal; hiding needs data-reveal="pending".
    const hidden = [...css.matchAll(/([^{}]+)\{[^{}]*opacity:\s*0\s*;/g)].map((m) => m[1]!.trim());
    // Keyframe steps (from / to / 40%) are not hiding rules: they only run where an animation is applied, and the
    // scrub story applies them only inside the reduced-motion + animation-timeline block (checked below).
    const rules = hidden.filter((sel) => !/^(from|to|\d+(\.\d+)?%)$/.test(sel));
    for (const sel of rules) expect(sel).toContain('[data-reveal="pending"]');
  });
  it("scroll-scrubbed animations apply only where motion is allowed and animation-timeline is supported", () => {
    const start = css.indexOf(
      "@media (prefers-reduced-motion: no-preference) {\n  @supports (animation-timeline: view())",
    );
    expect(start).toBeGreaterThan(-1);
    const end = css.indexOf("@keyframes scrub-in", start);
    const before = css.slice(0, start);
    const after = css.slice(end);
    // outside that block no rule may attach a scroll timeline
    expect(before).not.toMatch(/animation-timeline:\s*--scrub/);
    expect(after).not.toMatch(/animation-timeline:\s*--scrub/);
  });
});
