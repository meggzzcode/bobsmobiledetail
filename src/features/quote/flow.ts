/**
 * Pure logic of the three-step public quote flow (no React, no I/O). The components in
 * src/components/quote/ only render what this module computes, so every rule here is unit-tested.
 *
 * Pricing is NEVER computed here: it comes from src/shared/pricing.ts through pricing-client.ts
 * (docs/QUOTE-PRICING.md). Unknown is never 0.
 */
import {
  HELP_ME_CHOOSE,
  coverageGap,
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
/** Key of the history-state entry that marks a quote step (see QuoteFlow and the router's scroll restoration). */
export const STEP_STATE_KEY = "bmdQuoteStep";

export const STEP_TITLES: Record<StepId, string> = {
  1: "Vehicle",
  2: "Service",
  3: "Contact",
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
  street: string;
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
  street: "",
  city: "",
  zip: "",
  date: "",
  time: "",
  firstName: "",
  phone: "",
  contactPreference: "text",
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

/**
 * Toggle a concern. Two rules keep the answers predictable and free of contradictions:
 *  - "Not sure" is exclusive: choosing it clears the others, choosing another clears it.
 *  - "Inside and outside" already means interior AND exterior, so choosing it removes those two general chips
 *    (the specific ones, such as pet hair or stains, are kept); choosing "interior" or "exterior" afterwards
 *    narrows the answer and removes "Inside and outside". Concerns never add a charge.
 */
export function toggleConcern(current: readonly ConcernId[], id: ConcernId): ConcernId[] {
  if (current.includes(id)) return current.filter((c) => c !== id);
  if (id === "unsure") return ["unsure"];
  const rest = current.filter((c) => c !== "unsure");
  if (id === "both") return [...rest.filter((c) => c !== "interior" && c !== "exterior"), id];
  if (id === "interior" || id === "exterior") return [...rest.filter((c) => c !== "both"), id];
  return [...rest, id];
}

/**
 * The concern chips to offer. "Pet hair" is hidden while a compatible, paid pet-hair extra is offered: otherwise
 * the customer would decide the same thing twice (and one of the two would not be priced). The extra then carries it.
 */
export function concernChoicesFor<T extends { id: string }>(
  choices: readonly T[],
  extras: readonly { name: string }[],
  selected: readonly string[] = [],
): T[] {
  const petHairExtra = extras.some((x) => /pet[\s-]*hair/i.test(x.name));
  // An already-selected chip stays visible so the customer can still clear it.
  return choices.filter((c) => !(petHairExtra && c.id === "pet-hair" && !selected.includes(c.id)));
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

/** How a concern is named when we say what the customer mentioned. */
const MENTIONED: Record<string, string> = {
  interior: "the inside of your vehicle",
  "pet-hair": "pet hair",
  stains: "stains or spills",
  exterior: "the outside of your vehicle",
  both: "the inside and the outside",
};

/**
 * A plain explanation when the chosen service is focused on one area (as the owner configured it) and the
 * customer also mentioned the other. It never switches or recommends a replacement: different services are
 * alternatives, and Bob recommends the right combination. Null when nothing is known or nothing is left out.
 */
export function coverageNote(
  config: PricingConfig,
  serviceId: string,
  concerns: readonly string[],
): string | null {
  if (!isServiceChosen(serviceId)) return null;
  const gap = coverageGap(config, serviceId, concerns);
  if (!gap) return null;
  const svc = config.services.find((s) => s.id === serviceId);
  const pointsAtMissing = (c: string) =>
    (gap.missing === "interior"
      ? ["interior", "pet-hair", "stains", "both"]
      : ["exterior", "both"]
    ).includes(c);
  const said = concerns.filter(pointsAtMissing).map((c) => MENTIONED[c] ?? "");
  const what = said.filter(Boolean).join(" and ") || `the ${gap.missing} of your vehicle`;
  const focus = gap.scope === "interior" ? "inside" : "outside";
  return `You mentioned ${what}. ${svc?.name ?? "This service"} is focused on the ${focus} of the vehicle. Bob can recommend the right combination: choose “Help me choose” above, or add a note for him.`;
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
  /** One plain sentence about what Bob will still confirm, matching the actual calculation state. */
  note: string;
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
  else if (totalKind === "subtotal") {
    const sub: EstimateRow = {
      key: "total",
      label: "Estimated subtotal",
      value: formatCents(estimate.subtotalCents),
      total: true,
    };
    // Travel still to be confirmed is NOT in the subtotal: read it after the subtotal, never above it as if added.
    const t = rows.findIndex((r) => r.key === "travel");
    if (t >= 0 && estimate.travel.status === "to-confirm") rows.splice(t, 1, sub, rows[t]!);
    else rows.push(sub);
  }
  const onlyTravelUnknown =
    estimate.unknown.length > 0 && estimate.unknown.every((u) => u === "travel");
  const note =
    totalKind === "total"
      ? "Bob will confirm your final price before your appointment."
      : totalKind === "subtotal"
        ? onlyTravelUnknown
          ? "Bob will confirm any travel charge and your final price before your appointment."
          : "Bob will confirm the remaining charges and your final price before your appointment."
        : "Bob will prepare a personalized quote. No price is estimated here.";
  const announcement =
    totalKind === "total"
      ? `Estimated total ${formatCents(estimate.totalCents ?? 0)}.`
      : totalKind === "subtotal"
        ? `Estimated subtotal ${formatCents(estimate.subtotalCents)}. Some items are to be confirmed.`
        : "Personalized quote. Bob will confirm the price.";
  return { rows, priced: anyPriced, announcement, totalKind, note };
}

/** A short note about travel for the location step (never a made-up distance or fee). */
export function travelNote(config: PricingConfig, estimate: Estimate, zipOk: boolean): string {
  const t = config.travel;
  if (!config.showPrices) return "Travel charge to be confirmed by Bob.";
  if (estimate.travel.status === "included") return "Travel is included.";
  if (estimate.travel.status === "fee")
    return `Travel charge: ${formatCents(estimate.travel.cents ?? 0)}.`;
  if (t.kind === "mileage") {
    const inc =
      t.includedMiles > 0 ? `${t.includedMiles} miles from Hiram, GA included, then ` : "";
    return `Travel charge to be confirmed by Bob. It is based on distance (${inc}${formatCents(t.perMileCents)} per mile, ${t.basis === "round-trip" ? "round trip" : "one way"}).`;
  }
  if (t.kind === "zip") {
    return zipOk
      ? "Travel charge to be confirmed by Bob."
      : "Enter your ZIP code to see any known travel charge.";
  }
  return "Travel charge to be confirmed by Bob.";
}

/* ----------------------------------------------------------------------------------- validation */

export type FieldId =
  | "vehicle"
  | "makeModel"
  | "concerns"
  | "condition"
  | "service"
  | "extras"
  | "interests"
  | "street"
  | "city"
  | "zip"
  | "date"
  | "time"
  | "firstName"
  | "phone"
  | "contactPreference"
  | "email"
  | "notes"
  /** Not an input: a problem with the request as a whole (nothing the customer typed maps to it). */
  | "request";
export type FormErrors = Partial<Record<FieldId, string>>;

/** Fields in the order they appear on each step (the first one with an error gets focus). */
export const STEP_FIELDS: Record<StepId, FieldId[]> = {
  1: ["vehicle", "makeModel"],
  2: ["concerns", "condition", "service", "extras", "interests"],
  3: [
    "street",
    "city",
    "zip",
    "date",
    "time",
    "firstName",
    "phone",
    "contactPreference",
    "email",
    "notes",
    "request",
  ],
};
/** The step a field lives on. Always a NUMBER (an object-key lookup would give "3" and render no step). */
export const FIELD_STEP = (f: FieldId): StepId =>
  ([1, 2, 3] as StepId[]).find((s) => STEP_FIELDS[s].includes(f)) ?? 3;

export const FIELD_LABELS: Record<FieldId, string> = {
  vehicle: "Vehicle type",
  makeModel: "Make and model",
  concerns: "What needs attention",
  condition: "Vehicle condition",
  service: "Service",
  extras: "Optional extras",
  interests: "Other interests",
  street: "Street address",
  city: "City",
  zip: "ZIP code",
  date: "Preferred date",
  time: "Preferred time",
  firstName: "First name",
  phone: "Phone number",
  contactPreference: "How to reach you",
  email: "Email",
  notes: "Notes",
  request: "Your request",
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
    // A chosen service already says what the customer wants: concerns are then optional notes for Bob. They are
    // required only while there is no service (or "Help me choose"), because the recommendation needs them.
    if (f.concerns.length === 0 && !isServiceChosen(f.serviceId))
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

/**
 * Every field name the Worker's `invalid_input` answer can carry (the first path segment of a failed schema check,
 * plus the pricing fields it returns: vehicle, serviceId, extras, zip, pricingVersion). Names only, never values.
 * `request` is the Worker's name for a problem with the body as a whole (for example an unexpected key).
 */
const SERVER_FIELD: Record<string, FieldId> = {
  vehicle: "vehicle",
  makeModel: "makeModel",
  concerns: "concerns",
  concern: "concerns",
  conditionChoice: "condition",
  condition: "condition",
  serviceId: "service",
  service: "service",
  extras: "extras",
  additionalVehicle: "interests",
  recurring: "interests",
  flexibleDates: "time",
  street: "street",
  city: "city",
  zip: "zip",
  location: "city",
  date: "date",
  time: "time",
  firstName: "firstName",
  phone: "phone",
  contactPreference: "contactPreference",
  email: "email",
  notes: "notes",
};

/** Plain-language, non-technical wording for what the server refused (never a field name or a value). */
export const SERVER_FIELD_MESSAGES: Record<FieldId, string> = {
  vehicle: "Please choose the type of vehicle again.",
  makeModel: "Please shorten the make and model (80 characters at most, no line breaks).",
  concerns: "Please choose what you'd like help with again.",
  condition: "Please choose how you'd describe your vehicle again, or clear that answer.",
  service: "That service can't be requested for this vehicle. Please choose another.",
  extras: "One of your extras can't be added to this service. Please review your extras.",
  interests: "Please check the two options under “Anything else you're interested in?”.",
  street: "Please check your street address (100 characters at most, no line breaks).",
  city: "Please check your city (60 characters at most, no line breaks).",
  zip: "Enter a 5-digit ZIP code, like 30141.",
  date: "Choose today or a later date within the next year, or clear the date.",
  time: "Please choose your preferred time again, or clear it.",
  firstName: "Please check your first name (60 characters at most, no line breaks).",
  phone: "Enter a 10-digit phone number, like (770) 555-0123.",
  contactPreference: "Please choose how you'd like Bob to reach you again.",
  email: "Enter an email address like name@example.com.",
  notes: "Your notes are too long (1,500 characters at most). Please shorten them.",
  request:
    "We couldn't check part of this request. Please look over your answers and the estimate, then send again.",
};

/**
 * What to say when the server refused a value that this form's own check accepts (a rare disagreement). The
 * usual "enter a 10-digit number" would sit beside a number that looks right, so say what is true.
 */
const SERVER_ONLY_MESSAGES: Partial<Record<FieldId, string>> = {
  phone: "We couldn't use this phone number. Please check it and enter it again.",
  email: "We couldn't use this email address. Please check it and enter it again.",
  zip: "We couldn't use this ZIP code. Please check it and enter it again.",
};

/**
 * Maps the field names the Worker refused to this form's fields. Every name produces a specific message: an
 * unmapped name (or none at all) becomes a "request" problem on the last step, so the summary is never empty.
 * Pass the form to get accurate wording when the browser's own check accepts the refused value.
 */
export function serverFieldErrors(
  fields: readonly string[] | undefined,
  form?: Pick<QuoteForm, "phone" | "email" | "zip">,
): FormErrors {
  const out: FormErrors = {};
  for (const f of fields ?? []) {
    const id = SERVER_FIELD[f] ?? "request";
    const looksFine =
      !!form &&
      ((id === "phone" && isValidPhone(form.phone)) ||
        (id === "email" && isValidEmail(form.email)) ||
        (id === "zip" && isZip(form.zip.trim())));
    out[id] = (looksFine && SERVER_ONLY_MESSAGES[id]) || SERVER_FIELD_MESSAGES[id];
  }
  if (Object.keys(out).length === 0) out.request = SERVER_FIELD_MESSAGES.request;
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
    ...(f.concerns.length ? { concerns: f.concerns } : {}),
    ...(f.condition ? { conditionChoice: f.condition } : {}),
    location: "",
    ...(f.street.trim() ? { street: f.street.trim() } : {}),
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
export function photoMessage(
  reference: string | undefined,
  who?: { firstName?: string; vehicle?: string },
): string {
  // The reference is what lets Bob match a text from any number to the request in his Manager; the first name
  // and vehicle are a courtesy so he knows who it is at a glance. Built only when the customer taps the button.
  const name = who?.firstName?.trim();
  const vehicle = who?.vehicle?.trim();
  const intro = name ? `Hi Bob, it's ${name}.` : "Hi Bob,";
  const of = vehicle ? `my ${vehicle.toLowerCase()}` : "my vehicle";
  return reference
    ? `${intro} Here are some photos of ${of} for quote request ${reference}.`
    : `${intro} Here are some photos of ${of} for my quote request.`;
}
