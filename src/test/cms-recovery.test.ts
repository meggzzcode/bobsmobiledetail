import { describe, expect, it } from "vitest";
import { fillFile } from "../../scripts/content-shapes.mjs";
import { buildPricingConfig } from "@/shared/pricing-content";

/**
 * Draft recovery: an older or odd saved shape must still LOAD (the normalizer fills and repairs it), never
 * throw, never drop owner text, and never turn prices on.
 */
describe("tolerant content normalizer (old/odd shapes still load)", () => {
  it("wrong types fall back to safe defaults; unknown keys are kept; owner text is not dropped", () => {
    const out = fillFile("services", {
      pricesConfirmed: "true",
      services: [
        {
          id: "a-1",
          name: "A",
          visible: "yes",
          order: "3",
          prices: "125",
          inclusions: "one string",
          futureKey: "kept",
          tagline: "Owner text",
        },
        "garbage",
        null,
      ],
    }) as { pricesConfirmed: boolean; services: Record<string, unknown>[] };
    expect(out.pricesConfirmed).toBe(false);
    expect(out.services).toHaveLength(1);
    expect(out.services[0]).toMatchObject({
      id: "a-1",
      tagline: "Owner text",
      futureKey: "kept",
      visible: false,
      inclusions: [],
    });
  });
  it("missing or non-object files load as defaults, never throw", () => {
    for (const raw of [undefined, null, 5, "x", [], {}]) {
      const out = fillFile("services", raw) as { pricesConfirmed: boolean; services: unknown[] };
      expect(out.pricesConfirmed).toBe(false);
      expect(out.services).toEqual([]);
      expect(() => fillFile("extras", raw)).not.toThrow();
      expect(() => fillFile("travel", raw)).not.toThrow();
    }
  });
  it("the pricing builder tolerates odd price shapes and leaves prices unconfirmed/unknown, never 0", () => {
    const { config } = buildPricingConfig({
      services: { services: [{ id: "a-1", name: "A", visible: true, prices: "125" }] },
      extras: { extras: "nope" },
      travel: 7,
      showPrices: true,
      sample: false,
    } as never);
    const s = config.services[0]!;
    expect(Object.keys(s.prices)).toEqual([]);
    expect(config.extras).toEqual([]);
    expect(config.travel.kind).toBe("confirm");
  });
  it("an old stored key that is no longer in the editor (order) is harmless", () => {
    const { config } = buildPricingConfig({
      services: {
        services: [
          { id: "a-1", name: "A", visible: true, order: 50 },
          { id: "b-1", name: "B", visible: true, order: 1 },
        ],
      },
      extras: {},
      travel: {},
      showPrices: false,
      sample: false,
    } as never);
    expect(config.services.map((s) => s.id)).toEqual(["a-1", "b-1"]);
  });
});
