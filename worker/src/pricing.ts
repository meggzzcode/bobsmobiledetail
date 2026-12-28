/**
 * The Worker's copy of the pricing canon. It is built from the SAME three content files the static site builds
 * from (src/content/services.json, extras.json, travel.json), bundled into the Worker at build time, through
 * the SAME pure builder (src/shared/pricing-content.ts). The server never trusts a price from the browser.
 *
 * Environment mapping (must match the static build, see docs/QUOTE-PRICING.md "Keeping the Worker and the
 * site in sync"):
 *   ENVIRONMENT = "staging"  → price policy "staging" (STAGING_SHOW_PRICES !== "false" shows prices) and the
 *                              illustrative sample matrix, exactly like VITE_APP_ENV=staging.
 *   anything else            → production: prices only when services.json pricesConfirmed === true, and NEVER
 *                              the sample matrix.
 */
import { fillFile } from "../../scripts/content-shapes.mjs";
import { resolvePricePolicy, resolveStagingShowPrices } from "../../scripts/app-env.mjs";
import extrasRaw from "../../src/content/extras.json";
import servicesRaw from "../../src/content/services.json";
import travelRaw from "../../src/content/travel.json";
import zipMiles from "../../src/content/zip-miles.json";
import { pricingVersionOf, type PricingConfig } from "../../src/shared/pricing";
import { buildPricingConfig, type PricingIssue } from "../../src/shared/pricing-content";
import type { Env } from "./types";

const services = fillFile("services", servicesRaw);
const extras = fillFile("extras", extrasRaw);
const travel = fillFile("travel", travelRaw);

export interface CanonicalPricing {
  config: PricingConfig;
  version: string;
  issues: PricingIssue[];
}

const cache = new Map<string, CanonicalPricing>();

export function canonicalPricing(
  env: Pick<Env, "ENVIRONMENT" | "STAGING_SHOW_PRICES">,
): CanonicalPricing {
  if (override) return { config: override, version: pricingVersionOf(override), issues: [] };
  const staging = env.ENVIRONMENT === "staging";
  const showFlag = resolveStagingShowPrices(env.STAGING_SHOW_PRICES);
  const key = `${staging}|${showFlag}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const policy = resolvePricePolicy(staging ? "staging" : "production", {
    pricesConfirmed: services.pricesConfirmed === true,
    stagingShowPrices: showFlag,
  });
  const { config, issues } = buildPricingConfig({
    services,
    extras,
    travel,
    zipMiles,
    showPrices: policy.show,
    sample: staging,
  });
  const built = { config, version: pricingVersionOf(config), issues };
  // An invalid configuration never throws and never charges 0 (invalid amounts become "not priced", an invalid
  // travel table becomes "confirm individually"); it is reported ONCE per isolate so it shows in the Worker logs.
  // Owner-edited business settings only (service/zone names): no customer data is ever in `issues`.
  if (issues.length)
    console.warn(
      JSON.stringify({
        evt: "pricing_config_issues",
        count: issues.length,
        where: issues.slice(0, 10).map((i) => i.where),
      }),
    );
  cache.set(key, built);
  return built;
}

let override: PricingConfig | null = null;
/** TEST HOOK ONLY: replaces the bundled config (null restores it) so tests can change prices mid-flight. */
export function _setPricingForTests(config: PricingConfig | null): void {
  override = config;
}
