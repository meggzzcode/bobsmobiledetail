import { describe, expect, it } from "vitest";
import { priceSentence, visitText } from "@/components/manager/MemberCard";
import { zipEstimate } from "@/components/manager/quote/PrepareQuote";
import { computeEstimate, travelRuleText, type PricingConfig } from "@/shared/pricing";
import { buildPricingConfig } from "@/shared/pricing-content";
import shipped from "@/content/zip-miles.json";

const travel = { policy: "mileage", perMileAmount: "2", includedMiles: 25, basis: "one-way" };
const build = (zipMiles: unknown): PricingConfig =>
  buildPricingConfig({
    services: {},
    extras: {},
    travel,
    zipMiles,
    showPrices: true,
    sample: false,
  }).config;
const estimate = (cfg: PricingConfig, zip: string) =>
  computeEstimate(cfg, { vehicle: "suv", serviceId: "", extraIds: [], zip }).travel;

describe("travel estimate from a ZIP table (fictional distances)", () => {
  const cfg = build({ "00001": 30, "00002": 10, bad: 4, "00003": "9" });
  it("prices only listed ZIPs and never guesses", () => {
    expect(estimate(cfg, "00001")).toMatchObject({ status: "fee", cents: 1000 });
    expect(estimate(cfg, "00002").status).toBe("included");
    for (const zip of ["00003", "99999", ""])
      expect(estimate(cfg, zip)).toEqual({
        status: "to-confirm",
        label: "Travel confirmed with your price",
      });
  });
  it("ships distances: $2 for each mile past 25, and an unlisted ZIP is confirmed later", () => {
    expect((shipped as Record<string, number>)["30303"]).toBe(29);
    expect(estimate(build(shipped), "30303")).toMatchObject({ status: "fee", cents: 800 });
    expect(estimate(build(shipped), "30141").status).toBe("included");
    expect(estimate(build(shipped), "99501").status).toBe("to-confirm");
    expect(travelRuleText(cfg)).not.toMatch(/Bob confirms/);
  });
  it("gives the Manager the same distance from a ZIP or an address", () => {
    const zips = { "00001": 30 };
    expect(zipEstimate({ zip: "00001", location: "" }, zips)?.miles).toBe(30);
    expect(zipEstimate({ location: "12 Sample St, Hiram 00001" }, zips)?.miles).toBe(30);
    expect(zipEstimate({ location: "00001 Sample Rd" }, zips)).toBeNull();
  });
});

describe("confirmation text", () => {
  it("states the agreed price as an estimate, and says nothing without one", () => {
    expect(visitText("Sam Lee", "2030-01-02", "10:00 AM", 18500)).toMatch(
      /^Hi Sam, you're confirmed .*Estimated price: \$185\. It is an estimate and can change/,
    );
    expect(priceSentence(null)).toBe("");
    expect(visitText("Sam", "2030-01-02", "10:00 AM")).not.toMatch(/price/i);
  });
});
