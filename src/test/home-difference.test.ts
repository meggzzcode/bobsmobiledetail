import { describe, expect, it } from "vitest";
import { canShowComparison } from "@/components/site/BeforeAfter";
import { comparisons } from "@/content";

describe("home 'See what a visit changes' section", () => {
  it("has a displayable before/after pair in the demo content, so the section is not dead code", () => {
    // The 12-photo budget counts a pair as two photos; the sample gallery must leave room for one.
    expect(comparisons.some(canShowComparison)).toBe(true);
  });
});
