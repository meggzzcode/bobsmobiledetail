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
  totalUnknown: boolean;
  note: string;
} {
  const lines: BreakdownLine[] = [];
  if (!s.pricesShown) {
    return {
      lines: [],
      total: TO_CONFIRM,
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
    total: s.totalCents === null ? TO_CONFIRM : money(s.totalCents),
    totalUnknown: s.totalCents === null,
    note: s.sample ? "Sample prices for demonstration only." : "",
  };
}

/** Short customer-facing "estimate" text for list rows and the detail's requested-service section. */
export function estimateText(s: PricingSnapshot | null | undefined): string {
  if (!s || !s.pricesShown) return "";
  return s.totalCents === null
    ? s.serviceCents === null
      ? TO_CONFIRM
      : `From ${money(s.subtotalCents)} (${TO_CONFIRM.toLowerCase()})`
    : money(s.totalCents);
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
    estimate: estimateText(i.pricing),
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
