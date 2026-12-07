// @vitest-environment node
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { SAMPLE_PACK } from "@/features/toolkit/sample-pack";

describe("e2e fixtures", () => {
  it("e2e/toolkit-pack.fixture.json is the current sample pack (regenerate it when the pack changes)", () => {
    const fixture = JSON.parse(readFileSync("e2e/toolkit-pack.fixture.json", "utf8"));
    // JSON round trip drops `undefined`, exactly like the network does.
    expect(fixture).toEqual(JSON.parse(JSON.stringify(SAMPLE_PACK)));
    expect(fixture.isSample).toBe(true);
    expect(JSON.stringify(fixture)).not.toMatch(/calculator/i);
  });
});
