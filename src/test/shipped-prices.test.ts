/** The real price and add-on files, as Bob (or the suggestions) left them. */
import { describe, expect, it, vi } from "vitest";
import { fillFile } from "../../scripts/content-shapes.mjs";
import extrasRaw from "@/content/extras.json";
import servicesRaw from "@/content/services.json";
import travelRaw from "@/content/travel.json";
import { PRICE_CATEGORIES, publicPricingConfig } from "@/shared/pricing";
import { buildPricingConfig } from "@/shared/pricing-content";

vi.unmock("@/content/services.json");
vi.unmock("@/content/extras.json");

const build = (showPrices: boolean) =>
  buildPricingConfig({
    services: fillFile("services", servicesRaw),
    extras: fillFile("extras", extrasRaw),
    travel: fillFile("travel", travelRaw),
    showPrices,
    sample: false,
  });

describe("real price files", () => {
  it("have no mistakes, and every amount is a positive figure", () => {
    const { config, issues } = build(true);
    expect(issues).toEqual([]);
    for (const s of config.services)
      for (const c of PRICE_CATEGORIES) {
        const p = s.prices[c];
        if (p?.status === "priced") expect(p.cents).toBeGreaterThan(0);
      }
  });
  it("send no amount to the public while prices are unconfirmed", () => {
    expect(servicesRaw.pricesConfirmed).toBe(false);
    const shown = publicPricingConfig(build(false).config);
    expect(JSON.stringify(shown)).not.toMatch(/"cents":\d|"(car|suv|truck|large-suv)":\d/);
    expect(shown.travel).toMatchObject({ perMileCents: 0 });
  });
});
