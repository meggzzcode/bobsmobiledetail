import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import yaml from "js-yaml";
import { fillFile } from "../../scripts/content-shapes.mjs";
import extrasRaw from "@/content/extras.json";
import servicesRaw from "@/content/services.json";
import travelRaw from "@/content/travel.json";
import { pricingVersionOf } from "@/shared/pricing";
import {
  buildPricingConfig,
  normalizeServicePrices,
  normalizeTravel,
  type PricingIssue,
} from "@/shared/pricing-content";
import { SAMPLE_PRICES } from "@/shared/pricing-sample";

const services = fillFile("services", servicesRaw);
const extras = fillFile("extras", extrasRaw);
const travel = fillFile("travel", travelRaw);
const build = (o: Partial<Parameters<typeof buildPricingConfig>[0]> = {}) =>
  buildPricingConfig({ services, extras, travel, showPrices: true, sample: false, ...o });

describe("shipped content (production-safe)", () => {
  it("production pricesConfirmed stays false; no per-vehicle price or extra is shipped", () => {
    expect(services.pricesConfirmed).toBe(false);
    const { config, issues } = build();
    expect(issues).toEqual([]);
    for (const s of config.services) expect(s.prices).toEqual({});
    expect(config.extras).toEqual([]);
    // Bob's travel rule. The amount is hidden wherever prices are (see publicPricingConfig).
    expect(config.travel).toEqual({
      kind: "mileage",
      perMileCents: 200,
      includedMiles: 25,
      basis: "one-way",
    });
    expect(config.sample).toBe(false);
  });
  it("services keep their stable ids and are requestable without a price (explicit customQuote)", () => {
    const { config } = build();
    expect(config.services.map((s) => s.id).sort()).toEqual([
      "express-detail",
      "exterior-shine",
      "interior-refresh",
      "thorough-clean",
    ]);
    for (const s of config.services) expect(s.customQuote).toBe(true);
  });
  it("sample prices exist only when asked, equal the legacy starting prices, and never in production builds", () => {
    const sample = build({ sample: true }).config;
    expect(sample.sample).toBe(true);
    const legacy = Object.fromEntries(services.services.map((s) => [s.id, dollars(s.price)]));
    for (const s of sample.services) {
      const row = SAMPLE_PRICES[s.id];
      // Express Detail has no sample row: Bob's own figures are the only ones it ever had.
      if (row) expect(Math.min(...Object.values(row))).toBe(legacy[s.id]);
    }
    expect(JSON.stringify(build().config)).not.toMatch(/sample-|\(sample\)/i);
    expect(pricingVersionOf(sample)).not.toBe(pricingVersionOf(build().config));
  });
  it("the committed content has no pricing issues in any environment", () => {
    expect(build({ sample: true }).issues).toEqual([]);
  });
});
const dollars = (t: string) => Number(t.replace("$", "")) * 100;

describe("per-vehicle price normalization", () => {
  const norm = (raw: unknown) => {
    const issues: PricingIssue[] = [];
    return { prices: normalizeServicePrices(raw, "s", issues), issues };
  };
  const cat = (status: string, amount: string) => ({ status, amount });
  const empty = {
    car: cat("", ""),
    suv: cat("", ""),
    truck: cat("", ""),
    "large-suv": cat("", ""),
  };

  it("untouched = not configured (legacy text may apply)", () => {
    expect(norm({ samePrice: "", ...empty }).prices).toEqual({});
    expect(norm(undefined).prices).toEqual({});
  });
  it("same price for all vehicles fills categories without their own price", () => {
    const { prices } = norm({ samePrice: "$99", ...empty, suv: cat("", "120") });
    expect(prices.car).toEqual({ status: "priced", cents: 9900 });
    expect(prices.suv).toEqual({ status: "priced", cents: 12000 });
    expect(prices.truck).toEqual({ status: "priced", cents: 9900 });
    expect(prices["large-suv"]).toEqual({ status: "priced", cents: 9900 });
  });
  it("explicit unavailable / unpriced win over the same price", () => {
    const { prices } = norm({
      samePrice: "99",
      ...empty,
      truck: cat("unavailable", "50"),
      suv: cat("unpriced", ""),
    });
    expect(prices.truck).toEqual({ status: "unavailable" });
    expect(prices.suv).toEqual({ status: "unpriced" });
  });
  it("an invalid amount is reported and becomes unpriced, never 0 or another vehicle's price", () => {
    const { prices, issues } = norm({
      samePrice: "",
      ...empty,
      car: cat("priced", "12x"),
      suv: cat("", "100"),
    });
    expect(prices.car).toEqual({ status: "unpriced" });
    expect(prices.suv).toEqual({ status: "priced", cents: 10000 });
    expect(issues).toHaveLength(1);
    expect(issues[0]!.where).toBe("s.car");
    expect(norm({ samePrice: "0", ...empty }).prices.car).toEqual({ status: "unpriced" });
  });
  it("a configured service with a blank vehicle leaves it unpriced", () => {
    const { prices } = norm({ samePrice: "", ...empty, car: cat("", "100") });
    expect(prices.suv).toEqual({ status: "unpriced" });
  });
});

describe("travel policy normalization (exactly one)", () => {
  const n = (raw: object) => {
    const issues: PricingIssue[] = [];
    return { t: normalizeTravel({ ...travel, ...raw }, issues), issues };
  };
  it("defaults to confirm when unset, blank or unknown", () => {
    expect(n({ policy: "" }).t).toEqual({ kind: "confirm" });
    expect(n({ policy: "confirm" }).t).toEqual({ kind: "confirm" });
    const bad = n({ policy: "teleport" });
    expect(bad.t).toEqual({ kind: "confirm" });
    expect(bad.issues).toHaveLength(1);
  });
  it("included / flat", () => {
    expect(n({ policy: "included" }).t).toEqual({ kind: "included" });
    expect(n({ policy: "flat", flatAmount: "25" }).t).toEqual({ kind: "flat", cents: 2500 });
    const missing = n({ policy: "flat", flatAmount: "" });
    expect(missing.t).toEqual({ kind: "flat", cents: null });
    expect(missing.issues).toHaveLength(1);
  });
  it("zip: zones validated, no overlapping zips", () => {
    const ok = n({
      policy: "zip",
      zones: [
        { name: "A", zips: ["30101, 30102"], amount: "", included: true },
        { name: "B", zips: ["30103"], amount: "20", included: false },
      ],
    });
    expect(ok.issues).toEqual([]);
    expect(ok.t).toEqual({
      kind: "zip",
      zones: [
        { name: "A", zips: ["30101", "30102"], fee: "included" },
        { name: "B", zips: ["30103"], fee: 2000 },
      ],
    });
    const overlap = n({
      policy: "zip",
      zones: [
        { name: "A", zips: ["30101"], amount: "5", included: false },
        { name: "B", zips: ["30101"], amount: "6", included: false },
      ],
    });
    expect(overlap.t).toEqual({ kind: "confirm" });
    expect(overlap.issues[0]!.message).toMatch(/both/);
    expect(n({ policy: "zip", zones: [] }).t).toEqual({ kind: "confirm" });
    expect(
      n({ policy: "zip", zones: [{ name: "A", zips: ["12"], amount: "5", included: false }] }).t,
    ).toEqual({ kind: "confirm" });
    const nofee = n({
      policy: "zip",
      zones: [{ name: "A", zips: ["30101"], amount: "", included: false }],
    });
    expect(nofee.t).toMatchObject({ kind: "zip", zones: [{ fee: null }] });
    expect(nofee.issues).toHaveLength(1);
  });
  it("mileage needs rate, included miles and basis; otherwise confirm", () => {
    expect(
      n({ policy: "mileage", perMileAmount: "1.25", includedMiles: 10, basis: "round-trip" }).t,
    ).toEqual({
      kind: "mileage",
      perMileCents: 125,
      includedMiles: 10,
      basis: "round-trip",
    });
    for (const bad of [
      { perMileAmount: "" },
      { basis: "" },
      { includedMiles: -1 },
      { includedMiles: 2.5 },
    ]) {
      const r = n({
        policy: "mileage",
        perMileAmount: "1",
        includedMiles: 0,
        basis: "one-way",
        ...bad,
      });
      expect(r.t, JSON.stringify(bad)).toEqual({ kind: "confirm" });
      expect(r.issues).toHaveLength(1);
    }
  });
});

describe("extras normalization", () => {
  const ex = (over: object) => ({
    id: "pet",
    name: "Pet hair",
    active: true,
    amount: "40",
    vehicleAmounts: {},
    appliesTo: ["interior-refresh"],
    includedIn: [],
    description: "",
    ...over,
  });
  it("parses prices, overrides and references; missing price is unknown", () => {
    const { config, issues } = build({
      extras: {
        extras: [
          ex({ vehicleAmounts: { car: "", suv: "55", truck: "x", "large-suv": "" } }),
          ex({ id: "free", name: "Free", amount: "" }),
        ],
      },
    });
    expect(config.extras[0]).toMatchObject({
      id: "pet",
      cents: 4000,
      byVehicle: { suv: 5500 },
      active: true,
    });
    expect(config.extras[1]).toMatchObject({ id: "free", cents: null });
    expect(issues.map((i) => i.where)).toContain("extras.pet.truck");
  });
  it("reports unknown service references and contradictions, and an inactive default", () => {
    const { issues, config } = build({
      extras: {
        extras: [
          ex({
            appliesTo: ["ghost", "interior-refresh"],
            includedIn: ["interior-refresh"],
            active: undefined,
          }),
        ],
      },
    });
    expect(issues.map((i) => i.message).join("|")).toMatch(/unknown service "ghost"/);
    expect(issues.map((i) => i.message).join("|")).toMatch(/both/);
    expect(config.extras[0]!.active).toBe(false);
  });
  it("duplicate ids keep the first", () => {
    const { config, issues } = build({ extras: { extras: [ex({}), ex({ name: "Other" })] } });
    expect(config.extras).toHaveLength(1);
    expect(issues).toHaveLength(1);
  });
});

describe("legacy compatibility", () => {
  it("old price/priceMode strings are carried for display only", () => {
    const { config } = build();
    expect(config.services.find((s) => s.id === "exterior-shine")!.legacy).toEqual({
      mode: "starting",
      price: "$75",
    });
  });
  it("a service the owner configures stops using sample prices and legacy text", () => {
    const cfgd = {
      ...services,
      services: services.services.map((s) =>
        s.id === "exterior-shine"
          ? { ...s, prices: { ...s.prices, car: { status: "priced", amount: "80" } } }
          : s,
      ),
    };
    const { config } = build({ services: cfgd, sample: true });
    const s = config.services.find((x) => x.id === "exterior-shine")!;
    expect(s.prices.car).toEqual({ status: "priced", cents: 8000 });
    expect(s.prices.suv).toEqual({ status: "unpriced" }); // not borrowed from the sample, not from car
    expect(config.services.find((x) => x.id === "thorough-clean")!.prices.car).toEqual({
      status: "priced",
      cents: 17500,
    });
  });
});

describe("site pricing (real module)", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.resetModules();
  });
  const load = async (env: string, confirmed = false) => {
    vi.resetModules();
    vi.stubEnv("VITE_APP_ENV", env);
    if (env === "production") vi.stubEnv("VITE_DEMO_MODE", "false");
    if (confirmed)
      vi.doMock("@/content/services.json", () => ({
        default: { ...servicesRaw, pricesConfirmed: true },
      }));
    return import("@/content");
  };
  it("staging/demo use the sample matrix; production never does", async () => {
    const stg = await load("staging");
    expect(stg.pricingConfig.sample).toBe(true);
    expect(stg.priceLabel(stg.services[0]!)).toBe("Starting at $75");
    const prod = await load("production");
    expect(prod.pricingConfig.sample).toBe(false);
    expect(prod.pricingConfig.showPrices).toBe(false);
    expect(prod.priceLabel(prod.services[0]!)).toBe("Request a personalized quote");
    expect(prod.pricingConfig.services.every((s) => Object.keys(s.prices).length === 0)).toBe(true);
  });
  it("production with owner approval and no per-vehicle prices still shows the legacy text, not sample prices", async () => {
    const prod = await load("production", true);
    expect(prod.pricingConfig.showPrices).toBe(true);
    expect(prod.priceLabel(prod.services[0]!)).toBe("Starting at $75");
    expect(prod.pricingConfig.sample).toBe(false);
    vi.doUnmock("@/content/services.json");
  });
  it("the version is stable across loads", async () => {
    const a = (await load("staging")).pricingVersion;
    const b = (await load("staging")).pricingVersion;
    expect(a).toBe(b);
    expect(a).not.toBe((await load("production")).pricingVersion);
  });
});

describe(".pages.yml pricing fields", () => {
  const cfg = yaml.load(readFileSync(".pages.yml", "utf8")) as {
    content: {
      name: string;
      fields: {
        name: string;
        type?: string;
        readonly?: boolean;
        fields?: { name: string; fields?: { name: string }[] }[];
      }[];
    }[];
  };
  it("starting price is derived, not an editable field; per-vehicle fields and travel policy exist", () => {
    const svc = cfg.content.find((e) => e.name === "services")!;
    const list = svc.fields.find((f) => f.name === "services")!.fields!;
    const names = list.map((f) => f.name);
    expect(names).toEqual(
      expect.arrayContaining(["prices", "customQuote", "unavailable", "hidePrice", "upgradeTo"]),
    );
    expect(names).not.toContain("startingPrice");
    const prices = list.find((f) => f.name === "prices")!.fields!.map((f) => f.name);
    expect(prices).toEqual(["samePrice", "car", "suv", "truck", "large-suv"]);
    expect(JSON.stringify(list.find((f) => f.name === "prices"))).toMatch(/LOWEST/);
    expect(
      cfg.content.find((e) => e.name === "travel")!.fields.find((f) => f.name === "policy")!.type,
    ).toBe("select");
    expect(cfg.content.some((e) => e.name === "extras")).toBe(true);
  });
});
