// @vitest-environment node
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";
import { SAMPLE_PACK } from "@/features/toolkit/sample-pack";
import { toolkitPackSchema } from "@/features/toolkit/types";

const SRC = join(__dirname, "..");
const walk = (dir: string, out: string[] = []): string[] => {
  for (const n of readdirSync(dir)) {
    const p = join(dir, n);
    if (statSync(p).isDirectory()) walk(p, out);
    else out.push(p);
  }
  return out;
};
const rel = (f: string) => relative(SRC, f).replace(/\\/g, "/");

/** Owner-facing code and content for Growth and the partnership/visit screens (not tests). */
const growthFiles = walk(SRC).filter((f) => {
  const r = rel(f);
  return (
    /\.(ts|tsx|json)$/.test(f) &&
    !r.startsWith("test/") &&
    (r.startsWith("features/toolkit/") ||
      r.startsWith("components/growth/") ||
      /^routes\/manager\.(growth|partners|visits)/.test(r))
  );
});

const BANNED =
  /chatgpt|ai prompt|ai assistant|copy prompt|prompt generator|calculator|profitab|per hour|hourly|earnings|worthwhile|viab|minimum participation|minimum number of (customers|bookings)|friday series|recurring (series|visit|day)|24 hours|reminder \(/i;

describe("superseded features are gone", () => {
  it("the engine and UI files for the AI prompt and calculators do not exist", () => {
    for (const f of [
      "features/toolkit/calculator.ts",
      "features/toolkit/prompt.ts",
      "features/toolkit/ui/CalculatorTab.tsx",
      "features/toolkit/ui/PromptTab.tsx",
      "features/toolkit/ui/GuideTab.tsx",
      "features/toolkit/ui/ToolkitApp.tsx",
      "test/toolkit-calculator.test.ts",
      "test/toolkit-prompt.test.ts",
    ])
      expect(existsSync(join(SRC, f)), f).toBe(false);
  });

  it("no route exists for a prompt, assistant, calculator or earnings screen", () => {
    const routes = readdirSync(join(SRC, "routes")).filter((n) =>
      /prompt|assistant|calculator|earn|profit/i.test(n),
    );
    expect(routes).toEqual([]);
  });

  it("owner-facing code and wording contain none of the removed concepts", () => {
    const hits: string[] = [];
    for (const f of growthFiles) {
      const text = readFileSync(f, "utf8");
      const m = BANNED.exec(text);
      if (m) hits.push(`${rel(f)}: ${m[0]}`);
    }
    expect(hits).toEqual([]);
  });

  it("the pack schema no longer has an AI prompt, calculator defaults or pipeline guide", () => {
    const keys = Object.keys(toolkitPackSchema.shape);
    for (const k of ["promptTemplate", "calculatorDefaults", "guide"])
      expect(keys).not.toContain(k);
    expect(Object.keys(SAMPLE_PACK)).not.toContain("promptTemplate");
  });

  it("the real pack was regenerated without them, and an old pack still loads", () => {
    const real = JSON.parse(
      readFileSync(join(SRC, "features/toolkit/clients/bobs-mobile-detail/pack.json"), "utf8"),
    ) as Record<string, unknown>;
    for (const k of ["promptTemplate", "calculatorDefaults", "guide"])
      expect(Object.keys(real)).not.toContain(k);
    const old = {
      ...SAMPLE_PACK,
      promptTemplate: "x",
      guide: [],
      calculatorDefaults: { vehicles: 1 },
    };
    const parsed = toolkitPackSchema.safeParse(old);
    expect(parsed.success).toBe(true);
    expect(Object.keys(parsed.success ? parsed.data : {})).not.toContain("promptTemplate");
  });

  it("no automatic confirmation or reminder templates remain", () => {
    const ids = SAMPLE_PACK.templates.map((t) => t.id);
    expect(ids).not.toContain("cust-reminder");
    expect(ids).not.toContain("cust-confirm");
    expect(ids).not.toContain("cust-confirm-email");
    expect(ids).toEqual(expect.arrayContaining(["cust-review-sms", "cust-referral-sms"]));
  });
});
