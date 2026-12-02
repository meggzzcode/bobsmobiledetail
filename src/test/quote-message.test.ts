import { describe, expect, it } from "vitest";
import { EMPTY_QUOTE, buildQuoteMessage, validateQuote } from "@/features/quote/message";
import { filterServices, priceLabel, getService } from "@/content";

describe("quote message", () => {
  it("requires vehicle, concern and location", () => {
    expect(Object.keys(validateQuote(EMPTY_QUOTE)).sort()).toEqual(["concern", "location", "vehicle"]);
    expect(validateQuote({ ...EMPTY_QUOTE, vehicle: "suv", concern: "pet-hair", location: "  " }).location).toBeTruthy();
    expect(validateQuote({ ...EMPTY_QUOTE, vehicle: "suv", concern: "pet-hair", location: "Hiram, GA" })).toEqual({});
  });

  it("matches the directive example and omits empty fields", () => {
    const msg = buildQuoteMessage({ ...EMPTY_QUOTE, vehicle: "suv", concern: "pet-hair", location: "Hiram, GA", service: "Interior Refresh" });
    expect(msg).toBe(
      "Hi Bob! I'd like a mobile detailing quote.\n\nVehicle: SUV / Crossover\nMain concern: Pet hair\nLocation: Hiram, GA\nPreferred service: Interior Refresh\n\nCould you let me know your pricing and availability?",
    );
    expect(msg).not.toMatch(/undefined|Additional details/);
  });
});

describe("services content", () => {
  it("hides invisible services", () => {
    const base = { name: "X", order: 1, tagline: "", description: "", bestFor: "", focus: "", image: "", imageAlt: "", inclusions: [], priceMode: "quote", price: "" };
    const out = filterServices([{ ...base, id: "a", visible: false }, { ...base, id: "b", visible: true }]);
    expect(out.map((s) => s.id)).toEqual(["b"]);
  });
  it("never shows a placeholder price", () => {
    expect(priceLabel({ priceMode: "starting", price: "" })).toBe("Request a personalized quote");
    expect(priceLabel({ priceMode: "starting", price: "$120" })).toBe("Starting at $120");
    expect(priceLabel({ priceMode: "fixed", price: "$90" })).toBe("$90");
  });
  it("unknown service ids resolve to nothing", () => {
    expect(getService("deleted-service")).toBeUndefined();
    expect(getService("interior-refresh")?.name).toBe("Interior Refresh");
  });
});
