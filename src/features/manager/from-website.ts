import { getService, partnerships, services } from "@/content";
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
 * PRIVACY RULE: the demo manager is unprotected, so NOTHING a visitor types may appear in it.
 * Contact details and every free-text field are replaced with fixed placeholders; only values
 * picked from fixed lists (vehicle type, concern, a known service, date/time window, yes/no flags)
 * carry over. Tests in src/test/content.test.ts enforce this.
 */
export const DEMO_CONTACT = { phone: "(770) 555-0100", email: "demo.customer@example.com" };

const HIDDEN = {
  text: "(hidden in the demo to protect privacy)",
  notes: "The visitor added notes (hidden in the demo to protect privacy).",
  location: "Sample location (hidden in the demo)",
};
const PROPERTY_TYPES: string[] = partnerships.propertyTypes;
const ARRANGEMENTS: string[] = partnerships.arrangements;

/** Only a service name that exists in the content list is echoed back; anything else is dropped. */
function knownServiceName(name: string): string {
  const id = services.find((s) => s.name === name)?.id;
  return getService(id)?.name ?? "";
}

export function quoteToInquiry(q: QuoteState, windows: TimeWindow[]): NewInquiry {
  const w = windows.find((x) => x.id === q.time);
  return {
    kind: "quote",
    origin: "website-demo",
    name: "Website demo customer",
    ...DEMO_CONTACT,
    location: q.location.trim() ? HIDDEN.location : "",
    notes: q.notes.trim() ? HIDDEN.notes : "",
    vehicle: VEHICLES.find((v) => v.id === q.vehicle)?.label ?? "",
    makeModel: q.makeModel.trim() ? HIDDEN.text : "",
    concern: CONCERNS.find((c) => c.id === q.concern)?.label ?? "",
    service: knownServiceName(q.service),
    condition: q.condition.trim() ? HIDDEN.text : "",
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
    location: p.location.trim() ? HIDDEN.location : "",
    notes: p.notes.trim() ? HIDDEN.notes : "",
    org: "Sample community (name hidden in the demo)",
    propertyType: PROPERTY_TYPES.includes(p.type) ? p.type : "",
    arrangement: ARRANGEMENTS.includes(p.arrangement) ? p.arrangement : "",
    timeframe: p.timeframe.trim() ? HIDDEN.text : "",
    interest: p.interest.trim() ? HIDDEN.text : "",
  };
}

export const recordQuoteDemo = (q: QuoteState, windows: TimeWindow[]) =>
  addInquiry(quoteToInquiry(q, windows));
export const recordPartnerDemo = (p: PartnerState) => addInquiry(partnerToInquiry(p));
