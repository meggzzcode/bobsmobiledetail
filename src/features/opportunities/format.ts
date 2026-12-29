import { addDaysLocal, formatLocalDateShort, formatMoney } from "@/features/scheduling";
import { todayInGeorgia } from "@/shared/georgia-date";
import {
  type ContactMethod,
  type OpportunityCard,
  type OpportunityFilter,
} from "@/shared/opportunities";

export const FILTER_LABELS: Record<OpportunityFilter, string> = {
  all: "All",
  returning: "Returning customers",
  quote: "Prices given",
  maintenance: "Maintenance",
  other: "Other opportunities",
};

export const METHOD_LABELS: Record<ContactMethod, string> = {
  call: "Call",
  text: "Text",
  email: "Email",
};

/** Georgia "today" and the day N days later (the Worker validates the same boundary). */
export const today = (): string => todayInGeorgia();
export const inDays = (n: number): string => addDaysLocal(todayInGeorgia(), n);

/** "Last: Full detail on Tue, Sep 8 · $180 recorded". Amount only when the owner recorded one. */
export function lastServiceLine(c: OpportunityCard): string {
  const s = c.lastService;
  if (!s) return "";
  const amount = s.amountCents === null ? "" : ` · ${formatMoney(s.amountCents)} recorded`;
  return `Last service: ${s.service || "Detail"} on ${formatLocalDateShort(s.date)}${amount}`;
}

/** The owner's communicated price for a quote opportunity (never the website estimate). */
export function quoteLine(c: OpportunityCard): string {
  if (c.quoteAmountCents === undefined) return "";
  const since = c.primary.category === "quote" ? c.primary.sinceDate : "";
  const when = since ? ` on ${formatLocalDateShort(since)}` : "";
  return c.quoteAmountCents === null
    ? `You gave a price${when}`
    : `Your price${when}: ${formatMoney(c.quoteAmountCents)}`;
}

export function secondaryLine(c: OpportunityCard): string {
  return c.secondary.map((r) => r.label).join(" · ");
}
