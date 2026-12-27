/**
 * Owner-side display helpers for the quote workflow. Pure functions, no I/O, no clock.
 * PRICE TYPES stay apart (docs/QUOTE-PRICING.md section 1): this module only formats; it never converts one
 * kind of amount into another, and it never turns an unknown amount into 0.
 */
import { computeMileageFee, type MileagePolicy, type PricingSnapshot } from "@/shared/pricing";
import type { OwnerQuoteDto } from "@/shared/quote";
import type { Inquiry, QuoteInquiry } from "./types";

export const TO_CONFIRM = "To be confirmed";

export const money = (cents: number | null | undefined): string =>
  cents === null || cents === undefined
    ? ""
    : (cents / 100).toLocaleString("en-US", { style: "currency", currency: "USD" });

/** "$125" for whole dollars (customer text), "$125.50" otherwise. */
export const plainMoney = (cents: number): string =>
  cents % 100 === 0 ? `$${cents / 100}` : `$${(cents / 100).toFixed(2)}`;

export const CONTACT_LABEL = { text: "Text message", call: "Phone call", email: "Email" } as const;

export interface BreakdownLine {
  key: string;
  label: string;
  /** Formatted amount, "Included", or "To be confirmed". */
  amount: string;
  /** True when the amount is unknown (never shown as $0). */
  unknown: boolean;
}

/**
 * The price breakdown AS THE CUSTOMER SAW IT, from the immutable snapshot only. Names and amounts come from
 * the snapshot; the current catalogue is never consulted, so renaming, hiding or repricing a service later
 * changes nothing here.
 */
export function snapshotLines(s: PricingSnapshot): {
  lines: BreakdownLine[];
  total: string;
  totalLabel: string;
  totalUnknown: boolean;
  note: string;
} {
  const lines: BreakdownLine[] = [];
  if (!s.pricesShown) {
    return {
      lines: [],
      total: TO_CONFIRM,
      totalLabel: "Estimate",
      totalUnknown: true,
      note: "Prices were not shown to the customer, so they saw no estimate.",
    };
  }
  lines.push({
    key: "service",
    label: s.serviceName || "Service (help me choose)",
    amount: s.serviceCents === null ? TO_CONFIRM : money(s.serviceCents),
    unknown: s.serviceCents === null,
  });
  for (const e of s.extras)
    lines.push({
      key: `extra:${e.id}`,
      label: e.name,
      amount: e.cents === null ? TO_CONFIRM : money(e.cents),
      unknown: e.cents === null,
    });
  const t = s.travel;
  lines.push({
    key: "travel",
    label: t.label ? `Travel: ${t.label}` : "Travel",
    amount:
      t.status === "to-confirm" || t.cents === null
        ? TO_CONFIRM
        : t.status === "included" || t.cents === 0
          ? "Included"
          : money(t.cents),
    unknown: t.status === "to-confirm" || t.cents === null,
  });
  return {
    lines,
    total: estimateText(s),
    totalLabel: isSubtotal(s) ? "Estimated subtotal" : "Estimate",
    totalUnknown: s.totalCents === null,
    note: s.sample ? "Sample prices for demonstration only." : "",
  };
}

/**
 * The ONE estimate rule for the owner's screens (list row, record summary, Full request): a known total is
 * shown as that amount. With something still unpriced, it is the subtotal the customer saw (always labelled
 * "subtotal"), and "To be confirmed" only when nothing was priced. A starting figure ("From $95") is never shown as
 * if it were the estimate: the Full request lists the amounts the customer saw, line by line.
 * Returns "" when the customer saw no prices.
 */
export function estimateText(s: PricingSnapshot | null | undefined): string {
  if (!s || !s.pricesShown) return "";
  if (s.totalCents !== null) return money(s.totalCents);
  return isSubtotal(s) ? money(s.subtotalCents) : TO_CONFIRM;
}

/** True when the customer saw a subtotal of the priced items, with something else still to be confirmed. */
export function isSubtotal(s: PricingSnapshot | null | undefined): boolean {
  return !!s && s.pricesShown && s.totalCents === null && s.subtotalCents > 0;
}

/** True when the website total already contains a priced travel fee (so the fee is said once, inside the estimate). */
export function travelInEstimate(s: PricingSnapshot | null | undefined): boolean {
  if (!s || !s.pricesShown || s.totalCents === null) return false;
  const t = s.travel;
  return t.status !== "to-confirm" && t.status !== "included" && t.cents !== null && t.cents > 0;
}

/** "$265.00 (includes $25.00 travel)", "$245.00", "$185.00", "To be confirmed", or "" when the customer saw no prices. */
export function estimateAmountText(s: PricingSnapshot | null | undefined): string {
  const v = estimateText(s);
  if (!v) return "";
  return travelInEstimate(s) ? `${v} (includes ${money(s!.travel.cents)} travel)` : v;
}

/** "Estimate $265.00 (includes $25.00 travel)" / "Estimated subtotal $185.00" / "Estimate to be confirmed" (identical in the list and on the record), or "". */
export function estimateSentence(s: PricingSnapshot | null | undefined): string {
  const v = estimateAmountText(s);
  if (!v) return "";
  if (isSubtotal(s)) return `Estimated subtotal ${v}`;
  return `Estimate ${v === TO_CONFIRM ? v.toLowerCase() : v}`;
}

/** Travel status the customer saw, in words: "Travel to be confirmed", "Travel included", "Travel $25.00". */
export function travelStatusText(s: PricingSnapshot | null | undefined): string {
  if (!s || !s.pricesShown) return "";
  const t = s.travel;
  if (t.status === "to-confirm" || t.cents === null) return "Travel to be confirmed";
  if (t.status === "included" || t.cents === 0) return "Travel included";
  return `Travel ${money(t.cents)}`;
}

export function firstName(name: string): string {
  const w = name.trim().split(/\s+/)[0] ?? "";
  return w.replace(/[^\p{L}\p{N}'’-]/gu, "");
}

/**
 * Deterministic customer message from the SAVED quote. No AI, no randomness, no clock. The owner edits it
 * before using it; nothing is ever sent automatically.
 */
export function buildQuoteMessage(o: {
  customerName: string;
  vehicle: string;
  quote: Pick<OwnerQuoteDto, "service" | "extras" | "travel" | "finalCents" | "customerNote">;
  ownerName: string;
}): string {
  const q = o.quote;
  const first = firstName(o.customerName);
  const service = q.service.name || "the service";
  const extras = q.extras.map((e) => e.name);
  const what = extras.length ? `${service} with ${listJoin(extras)}` : service;
  const amount = q.finalCents === null ? "" : plainMoney(q.finalCents);
  const travel = (q.travel.cents ?? 0) > 0 ? ", including the travel charge" : "";
  const veh = o.vehicle.trim() ? `your ${o.vehicle.trim()}` : "your vehicle";
  const body =
    `Hi ${first || "there"}! Thanks for reaching out. For ${veh}, I can offer ${what} for ${amount}${travel}. ` +
    `Let me know if that works for you and we can arrange a convenient time.`;
  const note = q.customerNote.trim();
  return `${body}${note ? `\n\n${note}` : ""}\n\nThanks, ${o.ownerName}.`.replace(/\.\.$/, ".");
}

function listJoin(a: string[]): string {
  if (a.length <= 1) return a[0] ?? "";
  return `${a.slice(0, -1).join(", ")} and ${a[a.length - 1]}`;
}

/** What the list row shows for a quote request (concise, nothing empty). */
export function listPreview(i: QuoteInquiry): {
  vehicle: string;
  service: string;
  location: string;
  estimate: string;
  another: boolean;
} {
  return {
    vehicle: [i.vehicle, i.makeModel].filter(Boolean).join(" · "),
    service: i.service || i.concern,
    location: [i.city, i.zip].filter(Boolean).join(" ") || i.location,
    estimate: estimateSentence(i.pricing),
    another: i.additionalVehicle === true,
  };
}

export const hasEmail = (i: Pick<Inquiry, "email">) => i.email.trim() !== "";

/** Words for a quote's state in the owner's UI. */
export function quoteStateLabel(q: OwnerQuoteDto | null): string {
  if (!q) return "No quote yet";
  if (q.status === "communicated") return "Quote provided";
  return "Draft";
}

/** "$1.00" style rate, always with cents (a per-mile rate reads better as $1.00 than $1). */
const rate = (c: number) => `$${(c / 100).toFixed(2)}`;

/** The policy as one sentence, shown above the distance box. */
export function mileagePolicyText(p: MileagePolicy): string {
  return `${rate(p.perMileCents)} per mile after ${p.includedMiles} included ${p.includedMiles === 1 ? "mile" : "miles"} (${p.basis === "round-trip" ? "round trip" : "one way"}).`;
}

/**
 * The worked example for a driving distance, from computeMileageFee (the same function the Worker uses):
 * "25 mi one way, 15 included, 10 extra x $1.00 = $10.00". Never throws; an unusable distance returns null.
 */
export function mileageExample(o: {
  oneWayMiles: number;
  policy: MileagePolicy;
  override?: number | null;
  waive?: boolean;
}): { text: string; feeCents: number; extraMiles: number } | null {
  const r = computeMileageFee({
    oneWayMiles: o.oneWayMiles,
    policy: o.policy,
    override: o.override,
    waive: o.waive,
  });
  if (!r.ok) return null;
  const mi = (n: number) => `${n} mi`;
  const distance =
    o.policy.basis === "round-trip"
      ? `${mi(o.oneWayMiles)} one way = ${mi(r.billableMiles)} round trip`
      : `${mi(o.oneWayMiles)} one way`;
  const calc =
    r.extraMiles === 0
      ? `${distance}, ${r.includedMiles} included: no extra miles, no charge`
      : `${distance}, ${r.includedMiles} included, ${r.extraMiles} extra \u00d7 ${rate(r.perMileCents)} = ${money(r.computedCents)}`;
  const text = r.waived
    ? `${calc}. You waived it: ${money(0)}.`
    : r.overridden
      ? `${calc}. You set it to ${money(r.feeCents)}.`
      : `${calc}.`;
  return { text, feeCents: r.feeCents, extraMiles: r.extraMiles };
}

/** What is worth covering with this customer, as short topics (facts from the request and the saved price). */
export function talkingPoints(i: QuoteInquiry, quote: OwnerQuoteDto): [string, string][] {
  const extras = quote.extras.map((e) => e.name);
  const concerns = i.concerns?.length ? i.concerns.join(", ") : i.concern;
  const timing = [i.preferredDate, i.preferredTime, i.flexibleDates ? "flexible on dates" : ""]
    .filter(Boolean)
    .join(", ");
  const travel =
    quote.travel.waived === true
      ? "Waived"
      : quote.travel.cents === null
        ? "Still to confirm"
        : (quote.travel.cents ?? 0) === 0
          ? "Included"
          : money(quote.travel.cents);
  const rows: [string, string][] = [
    ["Service", quote.service.name || i.service || ""],
    ["Extras", extras.join(", ")],
    ["Concerns", concerns],
    ["Travel", travel],
    ["Timing", timing],
  ];
  return rows.filter(([, v]) => v.trim() !== "");
}
