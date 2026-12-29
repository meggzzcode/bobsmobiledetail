/**
 * PUBLIC pricing accessor for the quote form (and any page that shows prices). Everything here is pure or
 * read-only; it never touches the owner API and contains no owner-quote code.
 *
 * The build-time config comes from the SAME content files and builder as the Worker (see docs/QUOTE-PRICING.md),
 * so `getPublicPricing()` and `fetchLivePricing()` normally agree. The Worker is authoritative: if they differ
 * (the site was built before the last price change), a submission answers `pricing_changed` and stores nothing.
 */
import { API_BASE } from "@/config/runtime";
import { pricingConfig, pricingVersion } from "@/content";
import {
  HELP_ME_CHOOSE,
  applicableExtras,
  computeEstimate,
  nextTierUpgrade,
  publicPricingConfig,
  recommendService,
  removeInvalidExtras,
  startingPriceDisplay,
  type Estimate,
  type EstimateSeen,
  type PricingConfig,
  type PricingExtra,
  type PricingSelection,
  type PricingService,
  type Recommendation,
  type RemovedExtra,
  type StartingPriceDisplay,
  type TierUpgrade,
} from "@/shared/pricing";

export interface PublicPricing {
  /** Send this as `pricingVersion` with the request. */
  pricingVersion: string;
  config: PricingConfig;
}

/** The pricing this build was made with. Money is already removed when prices are not shown. */
export function getPublicPricing(): PublicPricing {
  return { pricingVersion, config: publicPricingConfig(pricingConfig) };
}

/** Services a customer can pick: visible and available, in display order. */
export function selectableServices(config: PricingConfig): PricingService[] {
  return config.services.filter((s) => s.visible && s.available).sort((a, b) => a.order - b.order);
}

/** Starting-price text for a card (derived; never a separately typed value). */
export function startingPriceFor(
  config: PricingConfig,
  service: PricingService,
): StartingPriceDisplay {
  return startingPriceDisplay(config, service);
}

export interface QuoteView {
  estimate: Estimate;
  /** Extras the customer may add to this selection. */
  extras: PricingExtra[];
  /** Selected extras that no longer apply (changing the service can do this). Tell the customer. */
  removedExtras: RemovedExtra[];
  /** The selection with those extras removed: use this as the new form state. */
  selection: PricingSelection;
  recommendation: (concerns: readonly string[]) => Recommendation;
  upgrade: TierUpgrade | null;
  /** The numbers to send as `estimateSeen` (mismatch detection only). */
  seen: EstimateSeen;
}

/** One call for everything the form needs to render for the current selection. */
export function quoteView(config: PricingConfig, selection: PricingSelection): QuoteView {
  const cleaned = removeInvalidExtras(selection, config);
  const sel: PricingSelection = { ...selection, extraIds: cleaned.selection.extraIds };
  const estimate = computeEstimate(config, sel);
  return {
    estimate,
    extras: applicableExtras(config, sel.serviceId === HELP_ME_CHOOSE ? "" : sel.serviceId),
    removedExtras: cleaned.removed,
    selection: sel,
    recommendation: (concerns) => recommendService(concerns, config.services),
    upgrade: nextTierUpgrade(config, sel.serviceId, sel.vehicle),
    seen: { subtotalCents: estimate.subtotalCents, totalCents: estimate.totalCents },
  };
}

export interface LivePricingResponse {
  pricingVersion: string;
  showPrices: boolean;
  sample: boolean;
  config: PricingConfig;
}

/**
 * The Worker's CURRENT pricing (GET /api/public/pricing), or null when it cannot be reached. Use it to refresh
 * a form that has been open for a while, or after a `pricing_changed` answer. Nothing is stored in the browser.
 */
export async function fetchLivePricing(
  fetcher: typeof fetch = fetch,
  base: string = API_BASE,
): Promise<LivePricingResponse | null> {
  try {
    const res = await fetcher(`${base}/api/public/pricing`, {
      headers: { Accept: "application/json" },
      cache: "no-store",
    });
    if (!res.ok) return null;
    const b = (await res.json()) as Partial<LivePricingResponse> & { ok?: boolean };
    if (b.ok !== true || typeof b.pricingVersion !== "string" || !b.config) return null;
    return {
      pricingVersion: b.pricingVersion,
      showPrices: b.showPrices === true,
      sample: b.sample === true,
      config: b.config,
    };
  } catch {
    return null;
  }
}

/** Miles from the full address (live site only), or null: the ZIP estimate then stands. */
export async function fetchTravelMiles(
  address: { street: string; city: string; zip: string },
  fetcher: typeof fetch = fetch,
  base: string = API_BASE,
): Promise<{ miles: number; sig: string } | null> {
  try {
    const res = await fetcher(`${base}/api/public/travel`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "same-origin",
      cache: "no-store",
      body: JSON.stringify(address),
    });
    const b = (await res.json()) as { miles?: unknown; sig?: unknown };
    return res.ok && typeof b.miles === "number" && typeof b.sig === "string"
      ? { miles: b.miles, sig: b.sig }
      : null;
  } catch {
    return null;
  }
}
