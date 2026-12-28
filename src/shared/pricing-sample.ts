/**
 * ILLUSTRATIVE SAMPLE pricing. Fictional numbers for the private demo and the staging site ONLY.
 *
 * - They are NOT Bob's prices, NOT approved, and NEVER used by a production build (buildPricingConfig is told
 *   `sample: false` there; src/test/pricing-content.test.ts proves production content contains none of them).
 * - They fill in ONLY for a service the owner has not configured per-vehicle prices for, so the demo can show
 *   the whole quote flow. The moment the owner configures a service, the sample for it disappears.
 * - The sample "Starting at" amounts equal the legacy display prices ($75 / $125 / $175), so nothing the
 *   demo/staging site showed before changes.
 */
import type { PricingExtra, PriceCategory, TravelPolicy } from "./pricing";

export const SAMPLE_PRICING_LABEL = "Sample prices for demonstration only. Not Bob's real prices.";

/** serviceId → cents per vehicle category. Car / SUV / truck / large SUV. */
export const SAMPLE_PRICES: Readonly<Record<string, Record<PriceCategory, number>>> = {
  "exterior-shine": { car: 7500, suv: 8500, truck: 9500, "large-suv": 10500 },
  "interior-refresh": { car: 12500, suv: 14500, truck: 15000, "large-suv": 17500 },
  "thorough-clean": { car: 17500, suv: 20000, truck: 22500, "large-suv": 25000 },
};

/**
 * Sample package ladder. Only the link; it makes no claim about what any package includes. It links ONLY
 * services with the same configured focus (Interior Refresh and Thorough Clean are both interior-focused);
 * Exterior Shine has no sample upgrade because no other exterior-focused service is configured.
 */
/**
 * Figures Bob has sent for only SOME vehicle sizes, shown in demo/staging while prices are unconfirmed.
 * A size left out stays unpriced ("Bob confirms price"): nothing is guessed. Never used in production.
 */
export const PREVIEW_STARTING: Readonly<Record<string, Partial<Record<PriceCategory, number>>>> = {
  "express-detail": { "large-suv": 18000 },
};

export const SAMPLE_UPGRADES: Readonly<Record<string, string>> = {
  "interior-refresh": "thorough-clean",
};

/** Sample optional extras (none are real offerings; none claims to be included in any package). */
export const SAMPLE_EXTRAS: readonly PricingExtra[] = [
  {
    id: "sample-pet-hair",
    name: "Pet hair removal (sample)",
    description: "Sample extra for the demonstration.",
    active: true,
    cents: 4000,
    byVehicle: { "large-suv": 5500 },
    appliesTo: ["interior-refresh", "thorough-clean"],
    includedIn: [],
  },
  {
    id: "sample-headlights",
    name: "Headlight clarity (sample)",
    description: "Sample extra for the demonstration.",
    active: true,
    cents: 6000,
    byVehicle: {},
    appliesTo: ["exterior-shine", "thorough-clean"],
    includedIn: [],
  },
];

/**
 * One example of every travel policy, for tests and design review. The demo/staging site itself keeps the
 * safe default ("confirm") because the real travel policy is an owner decision.
 */
export const SAMPLE_TRAVEL: Readonly<Record<TravelPolicy["kind"], TravelPolicy>> = {
  included: { kind: "included" },
  flat: { kind: "flat", cents: 2500 },
  zip: {
    kind: "zip",
    zones: [
      { name: "Sample zone A", zips: ["30101", "30102"], fee: "included" },
      { name: "Sample zone B", zips: ["30103", "30104"], fee: 2000 },
    ],
  },
  mileage: { kind: "mileage", perMileCents: 100, includedMiles: 10, basis: "one-way" },
  confirm: { kind: "confirm" },
};
