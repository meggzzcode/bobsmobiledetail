/**
 * Pure logic of the three-step public quote flow (no React, no I/O). The components in
 * src/components/quote/ only render what this module computes, so every rule here is unit-tested.
 *
 * Pricing is NEVER computed here: it comes from src/shared/pricing.ts through pricing-client.ts
 * (docs/QUOTE-PRICING.md). Unknown is never 0.
 */
import {
  HELP_ME_CHOOSE,
  formatCents,
  isServiceChosen,
  isZip,
  priceFor,
  validateSelection,
  type Estimate,
  type EstimateSeen,
  type PricingConfig,
  type PricingService,
  type RemovedExtra,
  type TierUpgrade,
} from "@/shared/pricing";
import {
  latestPreferredDate,
  type ContactPreference,
  type QuoteInquiryInput,
} from "@/shared/inquiry";
import {
  CONCERNS,
  CONDITIONS,
  VEHICLES,
  type ConcernId,
  type ConditionId,
  type VehicleId,
} from "./options";
import {
  isValidEmail,
  isValidPhone,
  isoToLocalDate,
  todayInGeorgia,
  type TimeWindow,
} from "./message";
import { startingPriceFor, quoteView, type QuoteView } from "./pricing-client";

export type StepId = 1 | 2 | 3;
export const STEP_TITLES: Record<StepId, string> = {
  1: "Your vehicle",
  2: "Your detail",
  3: "Your details",
};

/** Everything the customer has entered. Lives in component state only: never storage, URL or analytics. */
export interface QuoteForm {
  vehicle: VehicleId | "";
  makeModel: string;
  concerns: ConcernId[];
  condition: ConditionId | "";
  /** "" = nothing chosen yet, a stable service id, or HELP_ME_CHOOSE. */
  serviceId: string;
  extraIds: string[];
  /** True once the package-upgrade suggestion has been resolved (declined, accepted or passed over). */
  upgradeResolved: boolean;
  additionalVehicle: boolean;
  recurring: boolean;
  city: string;
  zip: string;
  date: string;
  time: string;
  firstName: string;
  phone: string;
  contactPreference: ContactPreference | "";
  email: string;
  notes: string;
}

export const EMPTY_FORM: QuoteForm = {
  vehicle: "",
  makeModel: "",
  concerns: [],
  condition: "",
  serviceId: "",
  extraIds: [],
  upgradeResolved: false,
  additionalVehicle: false,
  recurring: false,
  city: "",
  zip: "",
  date: "",
  time: "",
  firstName: "",
  phone: "",
  contactPreference: "",
  email: "",
  notes: "",
};

export const vehicleLabel = (id: string) => VEHICLES.find((v) => v.id === id)?.label ?? "";
export const concernLabel = (id: string) => CONCERNS.find((c) => c.id === id)?.label ?? "";
export const conditionLabel = (id: string) => CONDITIONS.find((c) => c.id === id)?.label ?? "";
export const CONTACT_LABELS: Record<ContactPreference, string> = {
  text: "Text",
  call: "Call",
  email: "Email",
};

/** Toggle a concern. "Not sure" is exclusive: choosing it clears the others, choosing another clears it. */
export function toggleConcern(current: readonly ConcernId[], id: ConcernId): ConcernId[] {
  if (current.includes(id)) return current.filter((c) => c !== id);
  if (id === "unsure") return ["unsure"];
  return [...current.filter((c) => c !== "unsure"), id];
}

/* ------------------------------------------------------------------------------ services & prices */

export type ServiceAvailability =
  { ok: true } | { ok: false; reason: "not_offered" | "needs_price" | "unavailable" };

/** Whether this service can be requested for this vehicle (same rules the Worker enforces). */
export function serviceAvailability(
  config: PricingConfig,
  serviceId: string,
  vehicle: string,
): ServiceAvailability {
  const problems = validateSelection(config, { vehicle, serviceId, extraIds: [] });
  for (const p of problems) {
    if (p.code === "vehicle_not_offered") return { ok: false, reason: "not_offered" };
    if (p.code === "service_needs_price") return { ok: false, reason: "needs_price" };
    if (
      p.code === "service_unknown" ||
      p.code === "service_hidden" ||
      p.code === "service_unavailable"
    )
      return { ok: false, reason: "unavailable" };
  }
  return { ok: true };
}

/**
 * The price text for a service card. Before a vehicle is chosen only the DERIVED starting price may show;
 * after, the vehicle-specific price, "Price to be confirmed" when unpriced, "Personalized quote" for
 * "other" vehicles or when prices are not shown. Never a made-up number.
 */
export function servicePriceText(
  config: PricingConfig,
  service: PricingService,
  vehicle: string,
): string {
  if (!vehicle) return startingPriceFor(config, service).text;
  if (!config.showPrices) return "Personalized quote";
  const p = priceFor(service, vehicle, { showPrices: config.showPrices });
  switch (p.state) {
    case "priced":
      return formatCents(p.cents);
    case "unavailable":
      return "Not offered for this vehicle";
    case "personalized":
      return "Personalized quote";
    default:
      return "Price to be confirmed";
  }
}

export interface Reconciled {
  form: QuoteForm;
  /** Visible, plain-language messages about anything that was removed or cleared. */
  notices: string[];
}

/**
 * After the vehicle, service or extras change: drop a service that cannot be requested for the vehicle and
 * extras that no longer apply, and say so. Never silently changes a choice.
 */
export function reconcile(config: PricingConfig, form: QuoteForm): Reconciled {
  const notices: string[] = [];
  let next = form;
  const svcName = (id: string) => config.services.find((s) => s.id === id)?.name ?? "That service";
  if (isServiceChosen(next.serviceId)) {
    const a = serviceAvailability(config, next.serviceId, next.vehicle);
    if (!a.ok) {
      const name = svcName(next.serviceId);
      notices.push(
        a.reason === "not_offered"
          ? `${name} isn't offered for this vehicle, so it was cleared. Please choose a service again.`
          : `${name} can't be requested right now, so it was cleared. Please choose a service again.`,
      );
      next = { ...next, serviceId: "", extraIds: [] };
    }
  }
  const view = quoteView(config, {
    vehicle: next.vehicle,
    serviceId: next.serviceId,
    extraIds: next.extraIds,
  });
  if (view.removedExtras.length) {
    const names = view.removedExtras.map((r) => extraName(config, r)).join(", ");
    const where = isServiceChosen(next.serviceId) ? svcName(next.serviceId) : "this choice";
    notices.push(
      `We removed ${names} because it doesn't apply to ${where}. Your other choices are unchanged.`,
    );
    next = { ...next, extraIds: view.selection.extraIds };
  }
  return { form: next, notices };
}

const extraName = (config: PricingConfig, r: RemovedExtra) =>
  config.extras.find((e) => e.id === r.id)?.name ?? "an extra";

/* ------------------------------------------------------------------------------- upgrade suggestion */

/** The one upgrade to show now, or null (not offered, already resolved, or prices not known). */
export function visibleUpgrade(view: QuoteView, form: QuoteForm): TierUpgrade | null {
  if (form.upgradeResolved) return null;
  return view.upgrade;
}

/* ----------------------------------------------------------------------------------- estimate text */

export interface EstimateRow {
  key: string;
  label: string;
  value: string;
  /** Visually emphasised total/subtotal row. */
  total?: boolean;
}

export interface EstimateDisplay {
  rows: EstimateRow[];
  /** False when nothing is priced (other vehicle, help me choose, prices hidden): a personalized quote. */
  priced: boolean;
  /** One-line text for the polite live region. */
  announcement: string;
  /** Kind of figure shown on the total row. */
  totalKind: "total" | "subtotal" | "none";
}

const money = (c: number | null) => (c === null ? "To be confirmed" : formatCents(c));

/** Concise breakdown of an estimate. Unknown components are labelled, never shown as 0. */
export function estimateDisplay(
  estimate: Estimate,
  ctx: { vehicle: string; serviceName: string; extraNames: Record<string, string> },
): EstimateDisplay {
  const rows: EstimateRow[] = [];
  const veh = vehicleLabel(ctx.vehicle);
  for (const l of estimate.lines) {
    if (l.kind === "service") {
      const personalized = l.status === "personalized" || l.id === HELP_ME_CHOOSE;
      rows.push({
        key: "service",
        label:
          l.id === HELP_ME_CHOOSE
            ? "Service"
            : `${ctx.serviceName || l.label}${veh ? ` — ${veh}` : ""}`,
        value:
          l.cents !== null
            ? formatCents(l.cents)
            : personalized
              ? "Personalized quote"
              : "Price to be confirmed",
      });
    } else if (l.kind === "extra") {
      rows.push({
        key: `extra:${l.id}`,
        label: ctx.extraNames[l.id] ?? l.label,
        value: l.cents !== null ? `+${formatCents(l.cents)}` : "To be confirmed",
      });
    } else {
      rows.push({
        key: "travel",
        label: "Travel",
        value:
          l.status === "priced"
            ? money(l.cents)
            : l.status === "included"
              ? "Included"
              : "To be confirmed",
      });
    }
  }
  const anyPriced = estimate.lines.some((l) => l.cents !== null);
  const totalKind: EstimateDisplay["totalKind"] = estimate.complete
    ? "total"
    : anyPriced
      ? "subtotal"
      : "none";
  if (totalKind === "total")
    rows.push({
      key: "total",
      label: "Estimated total",
      value: formatCents(estimate.totalCents ?? 0),
      total: true,
    });
  else if (totalKind === "subtotal")
    rows.push({
      key: "total",
      label: "Estimated subtotal",
      value: formatCents(estimate.subtotalCents),
      total: true,
    });
  const announcement =
    totalKind === "total"
      ? `Estimated total ${formatCents(estimate.totalCents ?? 0)}.`
      : totalKind === "subtotal"
        ? `Estimated subtotal ${formatCents(estimate.subtotalCents)}. Some items are to be confirmed.`
        : "Personalized quote. Bob will confirm the price.";
  return { rows, priced: anyPriced, announcement, totalKind };
}

/** A short note about travel for the location step (never a made-up distance or fee). */
export function travelNote(config: PricingConfig, estimate: Estimate, zipOk: boolean): string {
  const t = config.travel;
  if (!config.showPrices) return "Travel charge to be confirmed.";
  if (estimate.travel.status === "included") return "Travel is included.";
  if (estimate.travel.status === "fee")
    return `Travel charge: ${formatCents(estimate.travel.cents ?? 0)}.`;
  if (t.kind === "mileage") {
    const inc = t.includedMiles > 0 ? `${t.includedMiles} miles included, then ` : "";
    return `Travel charge to be confirmed. Travel is based on distance (${inc}${formatCents(t.perMileCents)} per mile, ${t.basis === "round-trip" ? "round trip" : "one way"}). Bob will confirm it.`;
  }
  if (t.kind === "zip") {
    return zipOk
      ? "Travel charge to be confirmed. Bob will confirm any applicable travel charge."
      : "Enter your ZIP code to see any known travel charge.";
  }
  return "Travel charge to be confirmed. Bob will confirm any applicable travel charge.";
}

/* ----------------------------------------------------------------------------------- validation */

export type FieldId =
  | "vehicle"
  | "concerns"
  | "service"
  | "city"
  | "zip"
  | "date"
  | "firstName"
  | "phone"
  | "contactPreference"
  | "email";
export type FormErrors = Partial<Record<FieldId, string>>;

export const STEP_FIELDS: Record<StepId, FieldId[]> = {
  1: ["vehicle"],
  2: ["concerns", "service"],
  3: ["city", "zip", "date", "firstName", "phone", "contactPreference", "email"],
};
export const FIELD_STEP = (f: FieldId): StepId =>
  (Object.keys(STEP_FIELDS) as unknown as StepId[]).find((s) => STEP_FIELDS[s].includes(f)) ?? 3;

export const FIELD_LABELS: Record<FieldId, string> = {
  vehicle: "Vehicle type",
  concerns: "What needs attention",
  service: "Service",
  city: "City",
  zip: "ZIP code",
  date: "Preferred date",
  firstName: "First name",
  phone: "Phone number",
  contactPreference: "How to reach you",
  email: "Email",
};

export function validateStep(
  step: StepId,
  f: QuoteForm,
  config: PricingConfig,
  today: string = todayInGeorgia(),
): FormErrors {
  const e: FormErrors = {};
  if (step === 1) {
    if (!VEHICLES.some((v) => v.id === f.vehicle)) e.vehicle = "Choose the type of vehicle.";
  }
  if (step === 2) {
    if (f.concerns.length === 0)
      e.concerns = "Choose at least one, or “Not sure — I'd like some advice”.";
    if (!f.serviceId) e.service = "Choose a service, or “Help me choose”.";
    else if (
      isServiceChosen(f.serviceId) &&
      !serviceAvailability(config, f.serviceId, f.vehicle).ok
    )
      e.service = "That service can't be requested for this vehicle. Please choose another.";
  }
  if (step === 3) {
    if (!f.city.trim()) e.city = "Enter your city.";
    if (!f.zip.trim()) e.zip = "Enter your 5-digit ZIP code.";
    else if (!isZip(f.zip.trim())) e.zip = "Enter a 5-digit ZIP code, like 30141.";
    if (f.date && (!isoToLocalDate(f.date) || f.date < today || f.date > latestPreferredDate()))
      e.date = "Choose today or a future date.";
    if (!f.firstName.trim()) e.firstName = "Enter your first name.";
    if (!f.phone.trim()) e.phone = "Enter your phone number.";
    else if (!isValidPhone(f.phone))
      e.phone = "Enter a 10-digit phone number, like (770) 555-0123.";
    if (!f.contactPreference) e.contactPreference = "Choose how you'd like Bob to reach you.";
    if (f.email.trim() ? !isValidEmail(f.email) : f.contactPreference === "email")
      e.email = f.email.trim()
        ? "Enter an email address like name@example.com."
        : "Enter your email address, since you chose email.";
  }
  return e;
}

/** The first step (1..3) that has a problem, with its errors; null when the whole form is valid. */
export function firstInvalidStep(
  f: QuoteForm,
  config: PricingConfig,
  today?: string,
): { step: StepId; errors: FormErrors } | null {
  for (const s of [1, 2, 3] as StepId[]) {
    const errors = validateStep(s, f, config, today);
    if (Object.keys(errors).length) return { step: s, errors };
  }
  return null;
}

/** Maps field names the Worker refused to this form's fields. */
export function serverFieldErrors(fields: readonly string[] | undefined): FormErrors {
  const map: Record<string, FieldId> = {
    vehicle: "vehicle",
    concerns: "concerns",
    concern: "concerns",
    serviceId: "service",
    extras: "service",
    pricingVersion: "service",
    city: "city",
    zip: "zip",
    location: "city",
    date: "date",
    firstName: "firstName",
    phone: "phone",
    email: "email",
    contactPreference: "contactPreference",
  };
  const out: FormErrors = {};
  for (const f of fields ?? []) {
    const id = map[f];
    if (id) out[id] = "Please check this answer.";
  }
  return out;
}

/* ------------------------------------------------------------------------------------- payload */

/**
 * The inquiry sent to the Worker. Names the customer saw are NOT sent for pricing-aware requests (the Worker
 * derives them); `estimateSeen` is only for mismatch detection and is never trusted for price.
 */
export function toPricedInput(
  f: QuoteForm,
  o: {
    submissionId: string;
    pricingVersion: string;
    seen: EstimateSeen;
    partnerRef?: string | undefined;
  },
): QuoteInquiryInput {
  const email = f.email.trim();
  return {
    kind: "quote",
    submissionId: o.submissionId,
    firstName: f.firstName.trim(),
    phone: f.phone.trim(),
    email,
    vehicle: f.vehicle as QuoteInquiryInput["vehicle"],
    concerns: f.concerns,
    ...(f.condition ? { conditionChoice: f.condition } : {}),
    location: "",
    city: f.city.trim(),
    zip: f.zip.trim(),
    makeModel: f.makeModel.trim(),
    service: "",
    serviceId: f.serviceId,
    extras: f.extraIds,
    contactPreference: f.contactPreference as ContactPreference,
    additionalVehicle: f.additionalVehicle,
    condition: "",
    date: f.date,
    time: f.time as QuoteInquiryInput["time"],
    flexibleDates: false,
    recurring: f.recurring,
    notes: f.notes.trim(),
    pricingVersion: o.pricingVersion,
    estimateSeen: o.seen,
    ...(o.partnerRef ? { partnerRef: o.partnerRef } : {}),
  };
}

/** Time-window label such as "Morning (8 AM to 12 PM)". */
export function timeText(id: string, windows: readonly TimeWindow[]): string {
  const w = windows.find((x) => x.id === id);
  return w ? `${w.label}${w.id === "flexible" ? "" : ` (${w.range})`}` : "";
}

/** The pre-filled text message for sending photos. Contains only the reference: no personal details. */
export function photoMessage(reference: string | undefined): string {
  return reference
    ? `Hi Bob, here are some photos of my vehicle for quote request ${reference}.`
    : "Hi Bob, here are some photos of my vehicle for my quote request.";
}
