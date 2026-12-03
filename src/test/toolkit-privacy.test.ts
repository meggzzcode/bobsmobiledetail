// @vitest-environment node
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";
import { SAMPLE_PACK } from "@/features/toolkit/sample-pack";
import { toolkitPackSchema } from "@/features/toolkit/types";

const SRC = join(__dirname, "..");
const PACK = join(SRC, "features/toolkit/clients/bobs-mobile-detail/pack.json");

function walk(dir: string, out: string[] = []): string[] {
  for (const n of readdirSync(dir)) {
    const p = join(dir, n);
    if (statSync(p).isDirectory()) walk(p, out);
    else out.push(p);
  }
  return out;
}

const appFiles = walk(SRC).filter((f) => {
  const rel = relative(SRC, f).replace(/\\/g, "/");
  return (
    /\.(ts|tsx|js|jsx|mjs|json)$/.test(f) &&
    !rel.startsWith("test/") &&
    !/\.test\.tsx?$/.test(rel) &&
    !rel.startsWith("features/toolkit/clients/")
  );
});

describe("real pack stays out of the public bundle", () => {
  it("no src module outside clients/ imports the real pack", () => {
    const offenders: string[] = [];
    for (const f of walk(SRC)) {
      const rel = relative(SRC, f).replace(/\\/g, "/");
      if (!/\.(ts|tsx|js|jsx|mjs)$/.test(f) || rel.startsWith("test/") || /\.test\.tsx?$/.test(rel))
        continue;
      const text = readFileSync(f, "utf8");
      if (
        /(from\s+|import\s*\(\s*|require\s*\(\s*|import\s+)["'`][^"'`]*bobs-mobile-detail[^"'`]*["'`]/.test(
          text,
        )
      )
        offenders.push(rel);
      if (/["'`][^"'`]*bobs-mobile-detail\/pack(\.json)?["'`]/.test(text)) offenders.push(rel);
    }
    expect(offenders).toEqual([]);
  });

  const real = toolkitPackSchema.parse(JSON.parse(readFileSync(PACK, "utf8")));

  it("real pack is valid, non-sample, with the owner's five properties", () => {
    expect(real.isSample).toBe(false);
    expect(real.prospects.map((p) => p.organization)).toEqual([
      "Overlook at Palisades",
      "Summerwell Legacy",
      "Covey Homes Greystone",
      "The Columns at Hiram",
      "Ten68 West",
    ]);
  });

  it("no real prospect name or phone appears in app modules", () => {
    const names = real.prospects.flatMap((p) =>
      [p.organization, p.website, p.address].filter(Boolean),
    ) as string[];
    const phones = real.prospects.flatMap(
      (p) =>
        [p.publicPhone ?? "", p.phoneNote ?? ""]
          .join(" ")
          .match(/\(?\d{3}\)?[\s.-]?\d{3}[\s.-]\d{4}/g) ?? [],
    );
    const digits = phones.map((x) => x.replace(/\D/g, ""));
    expect(names.length).toBeGreaterThan(5);
    expect(digits.length).toBeGreaterThan(0);
    for (const f of appFiles) {
      const text = readFileSync(f, "utf8");
      const lower = text.toLowerCase();
      const flat = text.replace(/\D/g, "");
      for (const n of names)
        expect(lower, `${relative(SRC, f)} contains ${n}`).not.toContain(n.toLowerCase());
      for (const d of digits)
        expect(flat, `${relative(SRC, f)} contains a real phone`).not.toContain(d);
    }
  });

  it("sample pack contains no real prospect data", () => {
    const s = JSON.stringify(SAMPLE_PACK).toLowerCase();
    for (const p of real.prospects) expect(s).not.toContain(p.organization.toLowerCase());
    expect(SAMPLE_PACK.isSample).toBe(true);
  });

  it("real and sample packs share the same wording (only prospects differ)", () => {
    const { prospects: _a, packId: _b, isSample: _c, label: _d, ...r } = real;
    const { prospects: _e, packId: _f, isSample: _g, label: _h, ...s } = SAMPLE_PACK;
    expect(r).toEqual(s);
  });

  it("real prospects never auto-fill a conflicting phone", () => {
    for (const p of real.prospects)
      if (/conflict/i.test(p.phoneNote ?? "")) expect(p.publicPhone).toBeNull();
  });
});
