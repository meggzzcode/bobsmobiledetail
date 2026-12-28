import { afterEach, describe, expect, it, vi } from "vitest";
import {
  resolveAppEnv,
  resolvePricePolicy,
  resolveStagingShowPrices,
} from "../../scripts/app-env.mjs";
import servicesJson from "@/content/services.json";

type Env = "demo" | "staging" | "production";

describe("price policy matrix (scripts/app-env.mjs)", () => {
  const cases: [Env, boolean, boolean | undefined, boolean, boolean][] = [
    // env, pricesConfirmed, stagingShowPrices, show, provisionalLabels
    ["demo", false, undefined, true, true],
    ["demo", true, undefined, true, false],
    ["staging", false, true, true, false], // staging display control on: prices, no estimate wording
    ["staging", true, true, true, false],
    ["staging", false, false, false, false], // staging display control off
    ["production", false, true, false, false], // staging flag can NEVER show prices in production
    ["production", false, undefined, false, false],
    ["production", true, false, true, false], // only the owner's approval shows them
    ["production", true, true, true, false],
  ];
  for (const [env, confirmed, staging, show, prov] of cases)
    it(`${env}, confirmed=${confirmed}, stagingShowPrices=${staging}`, () => {
      expect(
        resolvePricePolicy(env, { pricesConfirmed: confirmed, stagingShowPrices: staging }),
      ).toEqual({ show, provisionalLabels: prov });
    });
  it("only an explicit confirmed === true counts as owner approval", () => {
    for (const bad of [undefined, null, "true", 1] as unknown as boolean[])
      expect(resolvePricePolicy("production", { pricesConfirmed: bad }).show).toBe(false);
  });
  it("the staging flag defaults on and only 'false' turns it off", () => {
    expect(resolveStagingShowPrices(undefined)).toBe(true);
    expect(resolveStagingShowPrices("true")).toBe(true);
    expect(resolveStagingShowPrices("false")).toBe(false);
  });
  it("staging builds can never resolve to production and vice versa", () => {
    expect(resolveAppEnv("staging", "false")).toBe("staging");
    expect(resolveAppEnv(undefined, "false")).toBe("production");
  });
  it("the shipped content is NOT owner-approved for production", () => {
    expect(servicesJson.pricesConfirmed).toBe(false);
  });
});

describe("site pricing per build environment (real module, real content)", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.resetModules();
  });
  const load = async (
    env: Record<string, string>,
    confirmed = false,
    over?: Record<string, unknown>,
  ) => {
    vi.resetModules();
    for (const [k, v] of Object.entries(env)) vi.stubEnv(k, v);
    // Always one mock per load: servicesJson here is the blank-price copy from setup.ts.
    vi.doMock("@/content/services.json", () => ({
      default: {
        ...servicesJson,
        ...(confirmed || over ? { pricesConfirmed: confirmed, ...over } : {}),
      },
    }));
    return import("@/content");
  };
  const labels = (m: Awaited<ReturnType<typeof load>>) =>
    Object.fromEntries(m.services.map((s) => [s.id, m.priceLabel(s)]));

  it("staging shows the staging prices with no estimate/provisional wording", async () => {
    const m = await load({ VITE_APP_ENV: "staging" });
    expect(labels(m)).toEqual({
      "exterior-shine": "Starting at $75",
      "interior-refresh": "Starting at $125",
      "thorough-clean": "Starting at $175",
      "express-detail": "Starting at $180",
    });
    expect(m.provisionalPriceLabels()).toBe(false);
    expect(m.priceNote).toBe("");
  });
  it("staging with its display flag off requests quotes", async () => {
    const m = await load({ VITE_APP_ENV: "staging", VITE_STAGING_SHOW_PRICES: "false" });
    expect(Object.values(labels(m)).every((l) => l === "Request a personalized quote")).toBe(true);
  });
  it("production without owner approval never shows a price, whatever the staging flag says", async () => {
    const m = await load({ VITE_DEMO_MODE: "false", VITE_STAGING_SHOW_PRICES: "true" });
    expect(Object.values(labels(m)).every((l) => l === "Request a personalized quote")).toBe(true);
    expect(m.priceNote).toBe("");
  });
  it("production with owner approval shows prices, still no provisional wording", async () => {
    const m = await load({ VITE_DEMO_MODE: "false" }, true);
    expect(labels(m)["exterior-shine"]).toBe("Starting at $75");
    expect(m.provisionalPriceLabels()).toBe(false);
  });
  it("demo shows prices with provisional wording while unapproved", async () => {
    const m = await load({});
    expect(labels(m)["exterior-shine"]).toBe("Starting at $75");
    expect(m.provisionalPriceLabels()).toBe(true);
  });
  it("quote-only services stay quote-only in every environment", async () => {
    const quoteOnly = {
      services: [
        { ...servicesJson.services[0], id: "q", name: "Q", priceMode: "quote", price: "$99" },
        { ...servicesJson.services[0], id: "e", name: "E", priceMode: "starting", price: "" },
      ],
    };
    for (const env of [{ VITE_APP_ENV: "staging" }, { VITE_DEMO_MODE: "false" }, {}]) {
      const m = await load(env, true, quoteOnly);
      expect(Object.values(labels(m))).toEqual([
        "Request a personalized quote",
        "Request a personalized quote",
      ]);
    }
  });
});
