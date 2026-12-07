import { describe, expect, it } from "vitest";
import {
  HELP_ME_CHOOSE,
  PRICE_CATEGORIES,
  QUOTE_LABEL,
  applicableExtras,
  buildSnapshot,
  categoryPrice,
  computeEstimate,
  computeMileageFee,
  deriveStartingPrice,
  dollarsToCents,
  estimateMatches,
  formatCents,
  nextTierUpgrade,
  priceFor,
  pricingVersionOf,
  publicPricingConfig,
  recommendService,
  coverageGap,
  scopeFromFocus,
  removeInvalidExtras,
  startingPriceDisplay,
  travelFor,
  validateSelection,
  zoneConflicts,
  type PricingConfig,
  type PricingExtra,
  type PricingService,
  type TravelPolicy,
} from "@/shared/pricing";
import { SAMPLE_PRICES, SAMPLE_TRAVEL } from "@/shared/pricing-sample";

const svc = (
  id: string,
  prices: PricingService["prices"],
  over: Partial<PricingService> = {},
): PricingService => ({
  id,
  name: id,
  visible: true,
  available: true,
  customQuote: false,
  hidePrice: false,
  order: 1,
  upgradeTo: "",
  prices,
  ...over,
});
const priced = (c: Record<string, number>): PricingService["prices"] =>
  Object.fromEntries(Object.entries(c).map(([k, v]) => [k, { status: "priced", cents: v }]));

/** The configured focus of the real catalogue: Exterior Shine = exterior, Interior Refresh and Thorough Clean = interior. */
const SCOPES: Record<string, PricingService["scope"]> = {
  "exterior-shine": "exterior",
  "interior-refresh": "interior",
  "thorough-clean": "interior",
};
const SERVICES = ["exterior-shine", "interior-refresh", "thorough-clean"].map((id, i) =>
  svc(id, priced(SAMPLE_PRICES[id]!), { order: i + 1, customQuote: true, scope: SCOPES[id]! }),
);
const extra = (id: string, over: Partial<PricingExtra> = {}): PricingExtra => ({
  id,
  name: id,
  description: "",
  active: true,
  cents: 4000,
  byVehicle: {},
  appliesTo: ["interior-refresh", "thorough-clean"],
  includedIn: [],
  ...over,
});
const cfg = (over: Partial<PricingConfig> = {}): PricingConfig => ({
  services: SERVICES,
  extras: [extra("pet")],
  travel: { kind: "confirm" },
  showPrices: true,
  sample: false,
  ...over,
});
const sel = (vehicle: string, serviceId: string, extraIds: string[] = [], zip?: string) => ({
  vehicle,
  serviceId,
  extraIds,
  zip,
});

describe("money parsing and formatting (integer cents, no floats)", () => {
  it("parses owner text exactly", () => {
    expect(dollarsToCents("125")).toBe(12500);
    expect(dollarsToCents("$125")).toBe(12500);
    expect(dollarsToCents(" 125.5 ")).toBe(12550);
    expect(dollarsToCents("125.05")).toBe(12505);
    expect(dollarsToCents("0.29")).toBe(29); // 0.29 * 100 would be 28.999... in floats
    expect(dollarsToCents(75)).toBe(7500);
  });
  it("anything else is unknown, never 0", () => {
    for (const bad of [
      "",
      " ",
      "0",
      "0.00",
      "-5",
      "12.345",
      "1,250",
      "abc",
      "$",
      "1e3",
      null,
      undefined,
      NaN,
      1.5,
      -1,
      {},
    ])
      expect(dollarsToCents(bad as never), String(bad)).toBeNull();
  });
  it("formats", () => {
    expect(formatCents(7500)).toBe("$75");
    expect(formatCents(12550)).toBe("$125.50");
    expect(formatCents(100000)).toBe("$1,000");
    expect(formatCents(5)).toBe("$0.05");
  });
});

describe("every vehicle x every sample service", () => {
  for (const [id, row] of Object.entries(SAMPLE_PRICES))
    for (const cat of PRICE_CATEGORIES)
      it(`${id} / ${cat} = ${row[cat]}`, () => {
        const s = SERVICES.find((x) => x.id === id)!;
        expect(priceFor(s, cat)).toEqual({ state: "priced", cents: row[cat] });
        const e = computeEstimate(cfg({ extras: [] }), sel(cat, id));
        expect(e.serviceCents).toBe(row[cat]);
        expect(e.subtotalCents).toBe(row[cat]);
        expect(e.totalCents).toBeNull(); // travel defaults to "confirm": the subtotal is NOT a total
        expect(e.complete).toBe(false);
        expect(e.unknown).toEqual(["travel"]);
      });
  for (const id of Object.keys(SAMPLE_PRICES))
    it(`${id} / other is a personalized quote, never a price`, () => {
      const s = SERVICES.find((x) => x.id === id)!;
      expect(priceFor(s, "other")).toEqual({ state: "personalized" });
      const e = computeEstimate(cfg(), sel("other", id));
      expect(e.serviceCents).toBeNull();
      expect(e.lines[0]!.status).toBe("personalized");
      expect(e.unknown).toContain("service");
      expect(e.totalCents).toBeNull();
    });
  it("matches the documented sample matrix", () => {
    expect(SAMPLE_PRICES["exterior-shine"]).toEqual({
      car: 7500,
      suv: 8500,
      truck: 9500,
      "large-suv": 10500,
    });
    expect(SAMPLE_PRICES["interior-refresh"]).toEqual({
      car: 12500,
      suv: 14500,
      truck: 15000,
      "large-suv": 17500,
    });
    expect(SAMPLE_PRICES["thorough-clean"]).toEqual({
      car: 17500,
      suv: 20000,
      truck: 22500,
      "large-suv": 25000,
    });
  });
});

describe("missing / unavailable / unpriced / hidden / unapproved never become 0 or a neighbour's price", () => {
  const s = svc("x", {
    car: { status: "priced", cents: 10000 },
    suv: { status: "unpriced" },
    truck: { status: "unavailable" },
    // large-suv missing entirely
  });
  it("priceFor", () => {
    expect(priceFor(s, "car")).toEqual({ state: "priced", cents: 10000 });
    expect(priceFor(s, "suv")).toEqual({ state: "unpriced" });
    expect(priceFor(s, "truck")).toEqual({ state: "unavailable" });
    expect(priceFor(s, "large-suv")).toEqual({ state: "unpriced" });
    expect(priceFor(s, "spaceship")).toEqual({ state: "personalized" });
  });
  it("a priced entry with an invalid amount is unpriced", () => {
    for (const cents of [undefined, 0, -5, 1.5, NaN, 1e12]) {
      const bad = svc("b", { car: { status: "priced", cents: cents as number } });
      expect(priceFor(bad, "car")).toEqual({ state: "unpriced" });
      expect(deriveStartingPrice(bad)).toBeNull();
      expect(categoryPrice(bad, "car")).toEqual({ status: "unpriced" });
    }
  });
  it("estimate treats them as unknown", () => {
    const c = cfg({ services: [s], extras: [] });
    for (const v of ["suv", "truck", "large-suv"]) {
      const e = computeEstimate(c, sel(v, "x"));
      expect(e.serviceCents).toBeNull();
      expect(e.subtotalCents).toBe(0);
      expect(e.unknown).toContain("service");
    }
  });
  it("hidden prices (policy or per-service) are never exposed or computed", () => {
    expect(priceFor(s, "car", { showPrices: false })).toEqual({ state: "unpriced" });
    expect(priceFor({ ...s, hidePrice: true }, "car")).toEqual({ state: "unpriced" });
    const e = computeEstimate(cfg({ showPrices: false }), sel("car", "interior-refresh", ["pet"]));
    expect(e.pricesShown).toBe(false);
    expect(e.serviceCents).toBeNull();
    expect(e.subtotalCents).toBe(0);
    expect(e.unknown).toEqual(["service", "extra:pet", "travel"]);
    expect(startingPriceDisplay({ showPrices: false }, SERVICES[0]!)).toEqual({
      kind: "quote",
      text: QUOTE_LABEL,
    });
    expect(
      startingPriceDisplay({ showPrices: true }, { ...SERVICES[0]!, hidePrice: true }).kind,
    ).toBe("quote");
  });
});

describe("same price for all vehicles", () => {
  it("is just four equal entries", () => {
    const s = svc("flat", priced({ car: 9900, suv: 9900, truck: 9900, "large-suv": 9900 }));
    for (const c of PRICE_CATEGORIES)
      expect(priceFor(s, c)).toEqual({ state: "priced", cents: 9900 });
    expect(deriveStartingPrice(s)).toEqual({ cents: 9900, category: "car" });
  });
});

describe("starting price derivation", () => {
  it("is the lowest valid published price over eligible categories", () => {
    expect(deriveStartingPrice(SERVICES[0]!)).toEqual({ cents: 7500, category: "car" });
    expect(deriveStartingPrice(SERVICES[2]!)).toEqual({ cents: 17500, category: "car" });
  });
  it("excludes unavailable, unpriced and invalid entries", () => {
    const s = svc("m", {
      car: { status: "unavailable" },
      suv: { status: "unpriced" },
      truck: { status: "priced", cents: 0 },
      "large-suv": { status: "priced", cents: 25000 },
    });
    expect(deriveStartingPrice(s)).toEqual({ cents: 25000, category: "large-suv" });
  });
  it("is null when nothing is valid → personalized quote", () => {
    expect(deriveStartingPrice(svc("n", {}))).toBeNull();
    const d = startingPriceDisplay({ showPrices: true }, svc("n", { car: { status: "unpriced" } }));
    expect(d).toEqual({ kind: "quote", text: QUOTE_LABEL });
  });
  it("shows 'Starting at' from the derived price; legacy text only until prices are configured", () => {
    const legacy = { mode: "starting", price: "$75" };
    expect(startingPriceDisplay({ showPrices: true }, svc("l", {}, { legacy }))).toEqual({
      kind: "legacy",
      text: "Starting at $75",
    });
    expect(
      startingPriceDisplay(
        { showPrices: true },
        svc("l", { car: { status: "unpriced" } }, { legacy }),
      ).kind,
    ).toBe("quote");
    expect(
      startingPriceDisplay({ showPrices: true }, svc("l", priced({ car: 9000 }), { legacy })).text,
    ).toBe("Starting at $90");
    expect(
      startingPriceDisplay(
        { showPrices: true },
        svc("l", {}, { legacy: { mode: "fixed", price: "$50" } }),
      ).text,
    ).toBe("$50");
    expect(
      startingPriceDisplay(
        { showPrices: true },
        svc("l", {}, { legacy: { mode: "quote", price: "$50" } }),
      ).kind,
    ).toBe("quote");
    expect(startingPriceDisplay({ showPrices: false }, svc("l", {}, { legacy })).kind).toBe(
      "quote",
    );
  });
  it("the legacy price is NEVER used as a vehicle price", () => {
    const s = svc("l", {}, { legacy: { mode: "starting", price: "$75" } });
    expect(priceFor(s, "car")).toEqual({ state: "unpriced" });
    expect(
      computeEstimate(cfg({ services: [s], extras: [] }), sel("car", "l")).serviceCents,
    ).toBeNull();
  });
});

describe("validateSelection", () => {
  const c = cfg({
    services: [
      ...SERVICES,
      svc("hidden", priced({ car: 100 }), { visible: false }),
      svc("paused", priced({ car: 100 }), { available: false }),
      svc("nocar", { car: { status: "unavailable" }, suv: { status: "priced", cents: 100 } }),
      svc("strict", { car: { status: "unpriced" } }),
      svc("loose", { car: { status: "unpriced" } }, { customQuote: true }),
    ],
  });
  const codes = (v: string, s: string, e: string[] = [], zip?: string) =>
    validateSelection(c, sel(v, s, e, zip)).map((p) => p.code);
  it("accepts good selections, including 'other' and help-me-choose", () => {
    expect(codes("car", "interior-refresh")).toEqual([]);
    expect(codes("other", "interior-refresh")).toEqual([]);
    expect(codes("car", HELP_ME_CHOOSE)).toEqual([]);
    expect(codes("car", "")).toEqual([]);
    expect(codes("suv", "thorough-clean", ["pet"], "30101")).toEqual([]);
  });
  it("rejects tampering", () => {
    expect(codes("boat", "interior-refresh")).toEqual(["vehicle_invalid"]);
    expect(codes("car", "nope")).toEqual(["service_unknown"]);
    expect(codes("car", "hidden")).toEqual(["service_hidden"]);
    expect(codes("car", "paused")).toEqual(["service_unavailable"]);
    expect(codes("car", "nocar")).toEqual(["vehicle_not_offered"]);
    expect(codes("suv", "nocar")).toEqual([]);
    expect(codes("car", "strict")).toEqual(["service_needs_price"]);
    expect(codes("other", "strict")).toEqual([]); // personalized by definition
    expect(codes("car", "loose")).toEqual([]);
    expect(codes("car", "interior-refresh", ["ghost"])).toEqual(["extra_invalid"]);
    expect(codes("car", "interior-refresh", [], "3010")).toEqual(["zip_invalid"]);
    expect(codes("car", "interior-refresh", [], "abcde")).toEqual(["zip_invalid"]);
  });
});

describe("extras: compatibility, included, double charge", () => {
  const extras = [
    extra("pet"),
    extra("glass", {
      appliesTo: ["exterior-shine", "thorough-clean"],
      cents: 6000,
      byVehicle: { "large-suv": 9000 },
    }),
    extra("inactive", { active: false }),
    extra("wax", { appliesTo: ["thorough-clean"], includedIn: ["thorough-clean"] }),
    extra("anywhere", { appliesTo: [] }),
    extra("nocents", { cents: null }),
  ];
  const c = cfg({ extras });
  it("offers only active, applicable, not-already-included extras", () => {
    expect(applicableExtras(c, "interior-refresh").map((e) => e.id)).toEqual(["pet", "nocents"]);
    expect(applicableExtras(c, "thorough-clean").map((e) => e.id)).toEqual([
      "pet",
      "glass",
      "nocents",
    ]);
    expect(applicableExtras(c, "exterior-shine").map((e) => e.id)).toEqual(["glass"]);
    expect(applicableExtras(c, HELP_ME_CHOOSE).map((e) => e.id)).toEqual(["anywhere"]);
    expect(applicableExtras(c, SERVICES[0]).map((e) => e.id)).toEqual(["glass"]);
  });
  it("removeInvalidExtras reports what it removed and why", () => {
    const r = removeInvalidExtras(
      {
        serviceId: "thorough-clean",
        extraIds: ["pet", "wax", "inactive", "ghost", "glass", "pet", "anywhere"],
      },
      c,
    );
    expect(r.selection.extraIds).toEqual(["pet", "glass"]);
    expect(r.removed).toEqual([
      { id: "wax", reason: "included_in_service" },
      { id: "inactive", reason: "inactive" },
      { id: "ghost", reason: "unknown" },
      { id: "pet", reason: "duplicate" },
      { id: "anywhere", reason: "not_for_service" },
    ]);
  });
  it("changing the service drops extras that no longer apply", () => {
    const r = removeInvalidExtras({ serviceId: "exterior-shine", extraIds: ["pet", "glass"] }, c);
    expect(r.removed).toEqual([{ id: "pet", reason: "not_for_service" }]);
  });
  it("an included extra is never charged, even if sent", () => {
    const e = computeEstimate(c, sel("car", "thorough-clean", ["wax"]));
    expect(e.extrasCents).toBe(0);
    expect(e.lines.some((l) => l.id === "wax")).toBe(false);
  });
  it("prices extras per vehicle, with an override; a missing price is unknown, not 0", () => {
    expect(computeEstimate(c, sel("car", "exterior-shine", ["glass"])).extrasCents).toBe(6000);
    expect(computeEstimate(c, sel("large-suv", "exterior-shine", ["glass"])).extrasCents).toBe(
      9000,
    );
    const e = computeEstimate(c, sel("car", "interior-refresh", ["pet", "nocents"]));
    expect(e.extrasCents).toBe(4000);
    expect(e.unknown).toContain("extra:nocents");
    expect(e.totalCents).toBeNull();
  });
});

describe("travel: all five policies", () => {
  const zip: TravelPolicy = SAMPLE_TRAVEL.zip;
  const total = (t: TravelPolicy, z?: string, miles?: number) => {
    const e = computeEstimate(cfg({ travel: t, extras: [] }), {
      ...sel("car", "exterior-shine", [], z),
      oneWayMiles: miles,
    });
    return e;
  };
  it("default is confirm: never assumed free or charged", () => {
    const e = total({ kind: "confirm" });
    expect(e.travel.status).toBe("to-confirm");
    expect(e.totalCents).toBeNull();
    expect(e.subtotalCents).toBe(7500);
  });
  it("included", () => {
    const e = total({ kind: "included" });
    expect(e.travel.status).toBe("included");
    expect(e.totalCents).toBe(7500);
    expect(e.complete).toBe(true);
  });
  it("flat", () => {
    const e = total({ kind: "flat", cents: 2500 });
    expect(e.travel).toMatchObject({ status: "fee", cents: 2500 });
    expect(e.totalCents).toBe(10000);
    expect(total({ kind: "flat", cents: null }).travel.status).toBe("to-confirm");
    expect(total({ kind: "flat", cents: 0 }).travel.status).toBe("to-confirm");
  });
  it("zip: valid included zone, valid fee zone, unknown zip, missing zip, invalid zip, changed table", () => {
    expect(total(zip, "30101").travel.status).toBe("included");
    expect(total(zip, "30101").totalCents).toBe(7500);
    const fee = total(zip, "30103");
    expect(fee.travel).toMatchObject({ status: "fee", cents: 2000 });
    expect(fee.totalCents).toBe(9500);
    expect(total(zip, "99999").travel.status).toBe("to-confirm"); // unknown zip: not guessed
    expect(total(zip, undefined).travel.status).toBe("to-confirm");
    expect(total(zip, "123").travel.status).toBe("to-confirm"); // invalid
    const changed: TravelPolicy = {
      kind: "zip",
      zones: [{ name: "A", zips: ["30101"], fee: 3500 }],
    };
    expect(total(changed, "30101").totalCents).toBe(11000);
    expect(total(changed, "30103").travel.status).toBe("to-confirm"); // no longer covered
  });
  it("zip validation: overlapping zips are a conflict and never guess", () => {
    const bad: TravelPolicy = {
      kind: "zip",
      zones: [
        { name: "A", zips: ["30101", "30102"], fee: 1000 },
        { name: "B", zips: ["30102"], fee: 2000 },
      ],
    };
    expect(zoneConflicts(bad.zones)).toEqual(['30102 is in both "A" and "B"']);
    expect(zoneConflicts([{ name: "A", zips: ["30101", "30101"], fee: 1 }])).toEqual([
      "A: 30101 is listed twice",
    ]);
    expect(zoneConflicts([{ name: "A", zips: ["3010"], fee: 1 }])[0]).toMatch(/not a 5-digit/);
    expect(total(bad, "30102").travel.status).toBe("to-confirm");
    expect(zoneConflicts(zip.kind === "zip" ? zip.zones : [])).toEqual([]);
  });
  it("zip zone with an unknown fee is to-confirm, not free", () => {
    expect(
      travelFor(
        { kind: "zip", zones: [{ name: "A", zips: ["30101"], fee: null }] },
        { zip: "30101" },
      ).status,
    ).toBe("to-confirm");
  });
  it("mileage: the public form never guesses a distance", () => {
    expect(total(SAMPLE_TRAVEL.mileage).travel.status).toBe("to-confirm");
    expect(total(SAMPLE_TRAVEL.mileage, undefined, 25).travel).toMatchObject({
      status: "fee",
      cents: 1500,
    });
    expect(total(SAMPLE_TRAVEL.mileage, undefined, 8).travel.status).toBe("included"); // within allowance
  });
});

describe("computeMileageFee", () => {
  const one: { perMileCents: number; includedMiles: number; basis: "one-way" | "round-trip" } = {
    perMileCents: 100,
    includedMiles: 10,
    basis: "one-way",
  };
  const round = { ...one, basis: "round-trip" as const };
  const fee = (m: number, policy = one, o: object = {}) =>
    computeMileageFee({ oneWayMiles: m, policy, ...o });
  it("below / equal / above the included miles (one-way)", () => {
    expect(fee(4)).toMatchObject({ ok: true, billableMiles: 4, extraMiles: 0, feeCents: 0 });
    expect(fee(10)).toMatchObject({ extraMiles: 0, feeCents: 0 });
    expect(fee(11)).toMatchObject({ extraMiles: 1, feeCents: 100 });
    expect(fee(25)).toMatchObject({ extraMiles: 15, feeCents: 1500 });
  });
  it("rounds miles UP to whole miles", () => {
    expect(fee(10.01)).toMatchObject({ billableMiles: 11, extraMiles: 1, feeCents: 100 });
    expect(fee(10.99)).toMatchObject({ billableMiles: 11, feeCents: 100 });
    expect(fee(0.1)).toMatchObject({ billableMiles: 1, feeCents: 0 });
    expect(fee(0)).toMatchObject({ billableMiles: 0, feeCents: 0 });
  });
  it("round-trip counts twice, then rounds up", () => {
    expect(fee(5, round)).toMatchObject({ billableMiles: 10, extraMiles: 0, feeCents: 0 });
    expect(fee(5.2, round)).toMatchObject({ billableMiles: 11, extraMiles: 1, feeCents: 100 });
    expect(fee(6.1, round)).toMatchObject({ billableMiles: 13 }); // 12.2 → 13 (binary noise absorbed)
    expect(fee(20, round)).toMatchObject({ billableMiles: 40, extraMiles: 30, feeCents: 3000 });
  });
  it("owner override replaces the fee; waive wins over override", () => {
    expect(fee(25, one, { override: 500 })).toMatchObject({
      feeCents: 500,
      overridden: true,
      waived: false,
      computedCents: 1500,
    });
    expect(fee(25, one, { override: 0 })).toMatchObject({ feeCents: 0, overridden: true });
    expect(fee(25, one, { waive: true })).toMatchObject({
      feeCents: 0,
      waived: true,
      overridden: false,
      computedCents: 1500,
    });
    expect(fee(25, one, { waive: true, override: 500 })).toMatchObject({
      feeCents: 0,
      waived: true,
      overridden: false,
    });
  });
  it("rejects bad input instead of guessing", () => {
    expect(fee(-1)).toEqual({ ok: false, reason: "invalid_miles" });
    expect(fee(NaN)).toEqual({ ok: false, reason: "invalid_miles" });
    expect(fee(Infinity)).toEqual({ ok: false, reason: "invalid_miles" });
    expect(fee(5, { ...one, perMileCents: 1.5 })).toEqual({ ok: false, reason: "invalid_policy" });
    expect(fee(5, { ...one, includedMiles: -1 })).toEqual({ ok: false, reason: "invalid_policy" });
    expect(fee(5, { ...one, basis: "x" as never })).toEqual({
      ok: false,
      reason: "invalid_policy",
    });
    expect(fee(5, one, { override: -1 })).toEqual({ ok: false, reason: "invalid_override" });
    expect(fee(5, one, { override: 1.5 })).toEqual({ ok: false, reason: "invalid_override" });
  });
});

describe("estimate: unknown is never zero; a subtotal is not a total", () => {
  it("complete when everything is known", () => {
    const c = cfg({ travel: { kind: "flat", cents: 2500 }, extras: [extra("pet")] });
    const e = computeEstimate(c, sel("suv", "interior-refresh", ["pet"]));
    expect(e).toMatchObject({
      serviceCents: 14500,
      extrasCents: 4000,
      subtotalCents: 21000,
      totalCents: 21000,
      complete: true,
      unknown: [],
    });
    expect(e.lines.map((l) => l.kind)).toEqual(["service", "extra", "travel"]);
  });
  it("no package chosen: service unknown", () => {
    const e = computeEstimate(cfg(), sel("car", HELP_ME_CHOOSE));
    expect(e.unknown).toContain("service");
    expect(e.serviceCents).toBeNull();
    expect(e.totalCents).toBeNull();
  });
  it("never throws on garbage", () => {
    const e = computeEstimate(cfg(), sel("???", "nope", ["x", "y"], "bad"));
    expect(e.totalCents).toBeNull();
    expect(e.subtotalCents).toBe(0);
  });
  it("estimateMatches compares exactly", () => {
    const e = computeEstimate(cfg({ travel: { kind: "included" } }), sel("car", "exterior-shine"));
    expect(estimateMatches({ subtotalCents: 7500, totalCents: 7500 }, e)).toBe(true);
    expect(estimateMatches({ subtotalCents: 7500, totalCents: 1 }, e)).toBe(false);
    expect(estimateMatches({ subtotalCents: 7500, totalCents: null }, e)).toBe(false);
  });
});

describe("scopeFromFocus", () => {
  it("reads the owner's Focus text; anything unclear is unknown (never a claim)", () => {
    expect(scopeFromFocus("Exterior")).toBe("exterior");
    expect(scopeFromFocus("Interior")).toBe("interior");
    expect(scopeFromFocus("Interior with extra attention")).toBe("interior");
    expect(scopeFromFocus("Inside and outside")).toBe("both");
    expect(scopeFromFocus("Interior and exterior")).toBe("both");
    expect(scopeFromFocus("")).toBe("unknown");
    expect(scopeFromFocus("Premium")).toBe("unknown");
    expect(scopeFromFocus(undefined)).toBe("unknown");
  });
});

describe("recommendService (focus-driven; the real catalogue has no inside-and-outside service)", () => {
  const list = SERVICES;
  const rec = (...c: string[]) => recommendService(c, list).serviceId;
  it("points one-area concerns at the first offered service with that focus", () => {
    expect(rec("exterior")).toBe("exterior-shine");
    expect(rec("interior")).toBe("interior-refresh");
    expect(rec("pet-hair")).toBe("interior-refresh");
    expect(rec("stains")).toBe("interior-refresh");
    expect(rec("everyday", "exterior")).toBe("exterior-shine");
  });
  it("never calls an interior-focused service a cure for inside AND outside", () => {
    for (const c of [["both"], ["interior", "exterior"], ["pet-hair", "exterior"]]) {
      const r = recommendService(c, list);
      expect(r.serviceId).toBe(HELP_ME_CHOOSE);
      expect(r.reason).toBe("combination");
    }
  });
  it("recommends a both-focused service only when one is configured (fictional config)", () => {
    const fictional = [
      ...list,
      svc("fictional-inside-outside", priced({ car: 30000 }), { order: 4, scope: "both" }),
    ];
    expect(recommendService(["both"], fictional).serviceId).toBe("fictional-inside-outside");
    expect(recommendService(["pet-hair", "exterior"], fictional).serviceId).toBe(
      "fictional-inside-outside",
    );
    // a single-area request still prefers the single-area service
    expect(recommendService(["exterior"], fictional).serviceId).toBe("exterior-shine");
  });
  it("Not sure, nothing conclusive and no concerns ask Bob", () => {
    expect(rec("unsure")).toBe(HELP_ME_CHOOSE);
    expect(recommendService(["unsure"], list).reason).toBe("unsure");
    expect(rec("everyday")).toBe(HELP_ME_CHOOSE);
    expect(rec()).toBe(HELP_ME_CHOOSE);
  });
  it("order of concerns does not matter", () => {
    expect(rec("exterior", "stains")).toBe(rec("stains", "exterior"));
  });
  it("falls back when the target service is hidden or unavailable, and never recommends an unknown focus", () => {
    const hidden = list.map((s) => (s.id === "interior-refresh" ? { ...s, visible: false } : s));
    // the next interior-focused offered service is a legitimate match, never a made-up one
    expect(recommendService(["interior"], hidden).serviceId).toBe("thorough-clean");
    const noInterior = list.map((s) => (s.scope === "interior" ? { ...s, available: false } : s));
    expect(recommendService(["interior"], noInterior).serviceId).toBe(HELP_ME_CHOOSE);
    const unknownFocus = list.map((s) => ({ ...s, scope: "unknown" as const }));
    expect(recommendService(["exterior"], unknownFocus).serviceId).toBe(HELP_ME_CHOOSE);
    expect(
      recommendService(
        ["exterior"],
        list.map(({ scope: _s, ...r }) => r),
      ).serviceId,
    ).toBe(HELP_ME_CHOOSE);
  });
  it("reports the concerns it used and never claims inclusions", () => {
    const r = recommendService(["exterior", "everyday"], list);
    expect(r).toEqual({ serviceId: "exterior-shine", basis: ["exterior"] });
    expect(Object.keys(r).sort()).toEqual(["basis", "serviceId"]);
  });
});

describe("coverageGap (an explanation, never a switch)", () => {
  const c = cfg({ services: SERVICES });
  it("Exterior Shine plus pet hair: the inside is not what it is focused on", () => {
    expect(coverageGap(c, "exterior-shine", ["pet-hair"])).toEqual({
      missing: "interior",
      scope: "exterior",
    });
    expect(coverageGap(c, "exterior-shine", ["both"])).toEqual({
      missing: "interior",
      scope: "exterior",
    });
  });
  it("Interior Refresh plus an exterior concern: the outside is not covered", () => {
    expect(coverageGap(c, "interior-refresh", ["exterior", "stains"])).toEqual({
      missing: "exterior",
      scope: "interior",
    });
  });
  it("no gap when the focus matches, when nothing was mentioned, for help-me-choose, or when the focus is unknown", () => {
    expect(coverageGap(c, "exterior-shine", ["exterior"])).toBeNull();
    expect(coverageGap(c, "interior-refresh", ["pet-hair", "stains"])).toBeNull();
    expect(coverageGap(c, "exterior-shine", ["everyday", "unsure"])).toBeNull();
    expect(coverageGap(c, HELP_ME_CHOOSE, ["pet-hair"])).toBeNull();
    const unknown = cfg({ services: SERVICES.map((s) => ({ ...s, scope: "unknown" as const })) });
    expect(coverageGap(unknown, "exterior-shine", ["pet-hair"])).toBeNull();
  });
});

describe("nextTierUpgrade", () => {
  // Fictional links. Thorough Clean is interior-focused in the real catalogue, so it is a legitimate
  // upgrade for Interior Refresh and NEVER for Exterior Shine.
  const withUp = SERVICES.map((s) =>
    s.id === "interior-refresh" ? { ...s, upgradeTo: "thorough-clean" } : s,
  );
  const c = cfg({ services: withUp });
  it("gives the vehicle-specific price and the honest difference", () => {
    expect(nextTierUpgrade(c, "interior-refresh", "suv")).toEqual({
      fromId: "interior-refresh",
      toId: "thorough-clean",
      toName: "thorough-clean",
      fromCents: 14500,
      toCents: 20000,
      differenceCents: 5500,
    });
  });
  it("is never offered across different focus: an exterior service does not 'upgrade' to an interior one", () => {
    const crossed = SERVICES.map((s) =>
      s.id === "exterior-shine" ? { ...s, upgradeTo: "thorough-clean" } : s,
    );
    expect(nextTierUpgrade(cfg({ services: crossed }), "exterior-shine", "suv")).toBeNull();
    const reversed = SERVICES.map((s) =>
      s.id === "interior-refresh" ? { ...s, upgradeTo: "exterior-shine" } : s,
    );
    expect(nextTierUpgrade(cfg({ services: reversed }), "interior-refresh", "suv")).toBeNull();
  });
  it("is never offered when either focus is unknown (no invented claim)", () => {
    const unknownTo = withUp.map((s) =>
      s.id === "thorough-clean" ? { ...s, scope: "unknown" as const } : s,
    );
    expect(nextTierUpgrade(cfg({ services: unknownTo }), "interior-refresh", "suv")).toBeNull();
    const unset = withUp.map(({ scope: _s, ...r }) => r);
    expect(nextTierUpgrade(cfg({ services: unset }), "interior-refresh", "suv")).toBeNull();
  });
  it("an exterior upgrade is offered between genuinely exterior services, and to a both-focused one (fictional)", () => {
    const fictional = [
      ...SERVICES.map((s) =>
        s.id === "exterior-shine" ? { ...s, upgradeTo: "fictional-exterior-plus" } : s,
      ),
      svc("fictional-exterior-plus", priced({ suv: 12500, car: 11500 }), {
        order: 4,
        scope: "exterior",
      }),
    ];
    expect(nextTierUpgrade(cfg({ services: fictional }), "exterior-shine", "suv")).toMatchObject({
      toId: "fictional-exterior-plus",
      differenceCents: 4000,
    });
    const both = fictional.map((s) =>
      s.id === "fictional-exterior-plus" ? { ...s, scope: "both" as const } : s,
    );
    expect(nextTierUpgrade(cfg({ services: both }), "exterior-shine", "suv")).not.toBeNull();
  });
  it("is null unless both prices are known and it costs more", () => {
    expect(nextTierUpgrade(c, "interior-refresh", "other")).toBeNull();
    expect(nextTierUpgrade(c, "exterior-shine", "car")).toBeNull(); // no link
    expect(nextTierUpgrade(c, "nope", "car")).toBeNull();
    expect(nextTierUpgrade({ ...c, showPrices: false }, "interior-refresh", "car")).toBeNull();
    const unpriced = withUp.map((s) =>
      s.id === "thorough-clean" ? { ...s, prices: { car: { status: "unpriced" as const } } } : s,
    );
    expect(nextTierUpgrade(cfg({ services: unpriced }), "interior-refresh", "car")).toBeNull();
    const cheaper = withUp.map((s) =>
      s.id === "interior-refresh" ? { ...s, upgradeTo: "interior-refresh" } : s,
    );
    expect(nextTierUpgrade(cfg({ services: cheaper }), "interior-refresh", "car")).toBeNull();
    const hidden = withUp.map((s) => (s.id === "thorough-clean" ? { ...s, visible: false } : s));
    expect(nextTierUpgrade(cfg({ services: hidden }), "interior-refresh", "car")).toBeNull();
  });
});

describe("pricingVersion", () => {
  it("is deterministic and independent of list order and object key order", () => {
    const a = cfg();
    const b = cfg({ services: [...SERVICES].reverse() });
    expect(pricingVersionOf(a)).toBe(pricingVersionOf(b));
    expect(pricingVersionOf(a)).toMatch(/^p1-[0-9a-f]{14}$/);
    expect(pricingVersionOf(a)).toBe(pricingVersionOf(cfg()));
  });
  it("changes with prices, availability, extras, travel, visibility and the sample flag", () => {
    const base = pricingVersionOf(cfg());
    const diff = (c: PricingConfig) => expect(pricingVersionOf(c)).not.toBe(base);
    diff(
      cfg({
        services: SERVICES.map((s, i) =>
          i
            ? s
            : { ...s, prices: priced({ car: 7600, suv: 8500, truck: 9500, "large-suv": 10500 }) },
        ),
      }),
    );
    diff(cfg({ services: SERVICES.map((s, i) => (i ? s : { ...s, visible: false })) }));
    diff(cfg({ services: SERVICES.map((s, i) => (i ? s : { ...s, available: false })) }));
    diff(cfg({ extras: [extra("pet", { cents: 4100 })] }));
    diff(cfg({ extras: [] }));
    diff(cfg({ travel: { kind: "included" } }));
    diff(cfg({ sample: true }));
    diff(cfg({ showPrices: false }));
  });
  it("ignores names and descriptions (a typo fix does not invalidate open forms)", () => {
    const renamed = cfg({
      services: SERVICES.map((s) => ({ ...s, name: `${s.name} (new)` })),
      extras: [extra("pet", { name: "Renamed", description: "x" })],
    });
    expect(pricingVersionOf(renamed)).toBe(pricingVersionOf(cfg()));
  });
  it("when prices are hidden, unpublished amounts do not move the version or leave the Worker", () => {
    const hid = cfg({ showPrices: false });
    const edited = cfg({
      showPrices: false,
      services: SERVICES.map((s) => ({
        ...s,
        prices: priced(
          Object.fromEntries(PRICE_CATEGORIES.map((k) => [k, s.prices[k]!.cents! + 1])),
        ),
      })),
      extras: [extra("pet", { cents: 1 })],
    });
    expect(pricingVersionOf(hid)).toBe(pricingVersionOf(edited));
    const pub = publicPricingConfig(edited);
    expect(JSON.stringify(pub)).not.toMatch(/"cents":\d/);
    expect(pricingVersionOf(pub)).toBe(pricingVersionOf(edited));
  });
});

describe("snapshot", () => {
  it("captures exactly what was shown", () => {
    const c = cfg({ travel: { kind: "flat", cents: 2500 } });
    const s = sel("suv", "interior-refresh", ["pet"], "30101");
    const snap = buildSnapshot(c, s, computeEstimate(c, s), "2026-12-07T00:00:00.000Z");
    expect(snap).toMatchObject({
      v: 1,
      vehicle: "suv",
      serviceId: "interior-refresh",
      serviceName: "interior-refresh",
      serviceCents: 14500,
      extras: [{ id: "pet", name: "pet", cents: 4000 }],
      travel: { policy: "flat", status: "fee", cents: 2500, zip: "30101" },
      subtotalCents: 21000,
      totalCents: 21000,
      complete: true,
      unknown: [],
      pricesShown: true,
    });
    expect(snap.pricingVersion).toBe(pricingVersionOf(c));
  });
});
