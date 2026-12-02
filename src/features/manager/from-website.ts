import { CONCERNS, VEHICLES } from "@/features/quote/options";
import {
  formatPreferredDate,
  type PartnerState,
  type QuoteState,
  type TimeWindow,
} from "@/features/quote/message";
import { addInquiry } from "./store";
import type { NewInquiry } from "./types";

/**
 * Demo bridge: a website submission becomes an owner inbox item for this visit only.
 * Contact details are replaced with fictional ones so no real personal information is kept;
 * vehicle, service, location and appointment preferences carry over.
 */
export const DEMO_CONTACT = { phone: "(770) 555-0100", email: "demo.customer@example.com" };

export function quoteToInquiry(q: QuoteState, windows: TimeWindow[]): NewInquiry {
  const w = windows.find((x) => x.id === q.time);
  return {
    kind: "quote",
    origin: "website-demo",
    name: "Website demo customer",
    ...DEMO_CONTACT,
    location: q.location.trim(),
    notes: q.notes.trim()
      ? "The customer added notes (hidden in the demo to protect privacy)."
      : "",
    vehicle: VEHICLES.find((v) => v.id === q.vehicle)?.label ?? "",
    makeModel: q.makeModel.trim(),
    concern: CONCERNS.find((c) => c.id === q.concern)?.label ?? "",
    service: q.service,
    condition: q.condition.trim(),
    preferredDate: formatPreferredDate(q.date),
    preferredTime: w ? `${w.label} — ${w.range}` : "",
    flexibleDates: q.flexibleDates,
    recurring: q.recurring,
  };
}

export function partnerToInquiry(p: PartnerState): NewInquiry {
  return {
    kind: "partnership",
    origin: "website-demo",
    name: "Website demo contact",
    ...DEMO_CONTACT,
    location: p.location.trim(),
    notes: p.notes.trim() ? "The contact added notes (hidden in the demo to protect privacy)." : "",
    org: p.org.trim(),
    propertyType: p.type,
    arrangement: p.arrangement,
    timeframe: p.timeframe.trim(),
    interest: p.interest.trim(),
  };
}

export const recordQuoteDemo = (q: QuoteState, windows: TimeWindow[]) =>
  addInquiry(quoteToInquiry(q, windows));
export const recordPartnerDemo = (p: PartnerState) => addInquiry(partnerToInquiry(p));
