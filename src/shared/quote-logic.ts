/**
 * Pure owner-quote arithmetic shared by the Worker (authoritative) and the in-memory demo client, so the demo
 * can never show a number the real server would compute differently. Integer cents; unknown is never 0.
 */
import { computeMileageFee, type MileagePolicy, type PricingConfig } from "./pricing";
import type { OwnerQuoteExtra, QuoteDraftInput } from "./quote";

export interface QuoteTotals {
  subtotalCents: number;
  /** Null while any mandatory component is unknown. */
  totalCents: number | null;
  complete: boolean;
  /** "service", "extra:<id>", "additional", "travel". */
  unknown: string[];
}

export function computeQuoteTotals(o: {
  serviceCents: number | null;
  extras: OwnerQuoteExtra[];
  additional: { label: string; cents: number | null } | null;
  travelCents: number | null;
}): QuoteTotals {
  const unknown: string[] = [];
  let sub = 0;
  if (o.serviceCents === null) unknown.push("service");
  else sub += o.serviceCents;
  for (const e of o.extras)
    if (e.cents === null) unknown.push(`extra:${e.id}`);
    else sub += e.cents;
  if (o.additional) {
    if (o.additional.cents === null) unknown.push("additional");
    else sub += o.additional.cents;
  }
  if (o.travelCents === null) unknown.push("travel");
  else sub += o.travelCents;
  const complete = unknown.length === 0;
  return { subtotalCents: sub, totalCents: complete ? sub : null, complete, unknown };
}

export interface PreparedQuote {
  serviceName: string;
  travelCents: number | null;
  travelOverride: boolean;
  mileage: {
    oneWayMiles: number;
    basis: "one-way" | "round-trip";
    includedMiles: number;
    extraMiles: number;
    ratePerMileCents: number;
  } | null;
  totals: QuoteTotals;
  /** The owner's explicit all-inclusive amount, else the computed total (null when incomplete). */
  finalCents: number | null;
}

/**
 * Validates a draft against the canonical config and computes everything derived from it.
 * Travel (a mandatory component): waived → 0; mileage inputs → computeMileageFee (override/waive honoured);
 * a typed amount → that amount; travel policy "included" → 0; otherwise UNKNOWN.
 */
export function prepareQuote(
  config: Pick<PricingConfig, "services" | "travel">,
  d: QuoteDraftInput,
  websiteService: { id: string; name: string } | null,
): { ok: true; prepared: PreparedQuote } | { ok: false; fields: string[] } {
  const t = d.travel;
  if (t.waived && t.override) return { ok: false, fields: ["travel"] };
  const serviceName =
    d.serviceName ??
    (d.serviceId
      ? (config.services.find((s) => s.id === d.serviceId)?.name ??
        (websiteService?.id === d.serviceId ? websiteService.name : ""))
      : "");

  let travelCents: number | null = null;
  let travelOverride = false;
  let mileage: PreparedQuote["mileage"] = null;
  if (t.waived) travelCents = 0;
  else if (t.mileage) {
    const base: Partial<MileagePolicy> =
      config.travel.kind === "mileage"
        ? {
            perMileCents: config.travel.perMileCents,
            includedMiles: config.travel.includedMiles,
            basis: config.travel.basis,
          }
        : {};
    const perMileCents = t.mileage.ratePerMileCents ?? base.perMileCents;
    const includedMiles = t.mileage.includedMiles ?? base.includedMiles;
    const basis = t.mileage.basis ?? base.basis;
    if (perMileCents === undefined || includedMiles === undefined || !basis)
      return { ok: false, fields: ["travel"] };
    if (t.override && (t.cents === undefined || t.cents === null))
      return { ok: false, fields: ["travel"] };
    const f = computeMileageFee({
      oneWayMiles: t.mileage.oneWayMiles,
      policy: { perMileCents, includedMiles, basis },
      override: t.override ? t.cents : undefined,
    });
    if (!f.ok) return { ok: false, fields: ["travel"] };
    travelCents = f.feeCents;
    travelOverride = f.overridden;
    mileage = {
      oneWayMiles: t.mileage.oneWayMiles,
      basis,
      includedMiles,
      extraMiles: f.extraMiles,
      ratePerMileCents: perMileCents,
    };
  } else if (t.cents !== undefined && t.cents !== null) {
    travelCents = t.cents;
    travelOverride = t.override === true;
  } else if (config.travel.kind === "included") travelCents = 0;

  const totals = computeQuoteTotals({
    serviceCents: d.serviceCents,
    extras: d.extras,
    additional: d.additional,
    travelCents,
  });
  if (d.finalExplicit && d.finalCents === null) return { ok: false, fields: ["finalCents"] };
  return {
    ok: true,
    prepared: {
      serviceName,
      travelCents,
      travelOverride,
      mileage,
      totals,
      finalCents: d.finalExplicit ? d.finalCents : totals.totalCents,
    },
  };
}
