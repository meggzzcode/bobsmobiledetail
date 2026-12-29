/**
 * Server-side pricing integrity for a public quote request. The browser's numbers are never used for money:
 * the Worker recomputes the estimate from its canonical config, rejects an impossible selection, and, when the
 * customer's view is out of date (or its numbers do not match), answers `pricing_changed` WITHOUT storing
 * anything so the customer can review the new estimate and resubmit.
 */
import {
  buildSnapshot,
  computeEstimate,
  estimateMatches,
  removeInvalidExtras,
  validateSelection,
  type Estimate,
  type PricingSelection,
  type PricingSnapshot,
  type RemovedExtra,
  type SelectionProblem,
} from "../../src/shared/pricing";
import type { QuoteInquiryInput } from "../../src/shared/inquiry";
import { canonicalPricing } from "./pricing";
import type { Env } from "./types";

export interface PricingChangedBody {
  /** The Worker's current pricing version. */
  pricingVersion: string;
  /** Estimate for the selection with invalid extras removed; null when the selection itself is invalid. */
  estimate: Estimate | null;
  /** Extras that no longer apply (removed from `estimate`). */
  removedExtras: RemovedExtra[];
  /** Why the selection is no longer valid (service hidden, vehicle not offered, ...). */
  problems: SelectionProblem[];
}

export type PricingCheck =
  | { ok: true; snapshot: PricingSnapshot | null; serviceName: string }
  | { ok: false; kind: "invalid"; fields: string[] }
  | { ok: false; kind: "pricing_changed"; body: PricingChangedBody };

const FIELD: Record<SelectionProblem["code"], string> = {
  vehicle_invalid: "vehicle",
  service_unknown: "serviceId",
  service_hidden: "serviceId",
  service_unavailable: "serviceId",
  vehicle_not_offered: "serviceId",
  service_needs_price: "serviceId",
  extra_invalid: "extras",
  zip_invalid: "zip",
};

/** A request is pricing-aware when it carries any of the vehicle-pricing fields (new forms always do). */
export const isPricingAware = (v: QuoteInquiryInput): boolean =>
  v.serviceId !== undefined ||
  (v.extras?.length ?? 0) > 0 ||
  v.pricingVersion !== undefined ||
  (v.estimateSeen !== undefined && v.estimateSeen !== null) ||
  v.zip !== undefined;

export function checkQuotePricing(
  env: Pick<Env, "ENVIRONMENT" | "STAGING_SHOW_PRICES">,
  v: QuoteInquiryInput,
  nowIso: string,
  /** Verified miles from the full address; without it the ZIP table applies. */
  oneWayMiles?: number,
): PricingCheck {
  if (!isPricingAware(v)) return { ok: true, snapshot: null, serviceName: "" };
  if (v.pricingVersion === undefined)
    return { ok: false, kind: "invalid", fields: ["pricingVersion"] };
  const { config, version } = canonicalPricing(env);
  const selection: PricingSelection = {
    vehicle: v.vehicle,
    serviceId: v.serviceId ?? "",
    extraIds: v.extras ?? [],
    zip: v.zip,
    oneWayMiles,
  };
  const problems = validateSelection(config, selection);
  const changed = (): PricingCheck => {
    const { selection: cleaned, removed } = removeInvalidExtras(selection, config);
    const selectionOk = !problems.some((p) => p.code !== "extra_invalid");
    return {
      ok: false,
      kind: "pricing_changed",
      body: {
        pricingVersion: version,
        estimate: selectionOk
          ? computeEstimate(config, { ...selection, extraIds: cleaned.extraIds })
          : null,
        removedExtras: removed,
        problems,
      },
    };
  };
  if (v.pricingVersion !== version) return changed();
  if (problems.length)
    return {
      ok: false,
      kind: "invalid",
      fields: [...new Set(problems.map((p) => FIELD[p.code]))],
    };
  const estimate = computeEstimate(config, selection);
  if (v.estimateSeen && !estimateMatches(v.estimateSeen, estimate)) return changed();
  const snapshot = buildSnapshot(config, selection, estimate, nowIso);
  return { ok: true, snapshot, serviceName: snapshot.serviceName };
}
