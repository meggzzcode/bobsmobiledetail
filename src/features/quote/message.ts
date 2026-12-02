import { CONCERNS, VEHICLES } from "./options";

export interface QuoteState {
  vehicle: string;
  concern: string;
  location: string;
  name: string;
  makeModel: string;
  service: string; // service display name, already resolved
  times: string;
  condition: string;
  notes: string;
  recurring: boolean;
}

export const EMPTY_QUOTE: QuoteState = {
  vehicle: "",
  concern: "",
  location: "",
  name: "",
  makeModel: "",
  service: "",
  times: "",
  condition: "",
  notes: "",
  recurring: false,
};

export type QuoteErrors = Partial<Record<"vehicle" | "concern" | "location", string>>;

export function validateQuote(q: QuoteState): QuoteErrors {
  const e: QuoteErrors = {};
  if (!VEHICLES.some((v) => v.id === q.vehicle)) e.vehicle = "Choose your vehicle type.";
  if (!CONCERNS.some((c) => c.id === q.concern)) e.concern = "Choose what needs the most attention.";
  if (!q.location.trim()) e.location = "Enter your city or ZIP code.";
  return e;
}

/** Builds the customer's message. Only populated fields appear. */
export function buildQuoteMessage(q: QuoteState): string {
  const vehicle = VEHICLES.find((v) => v.id === q.vehicle)?.label;
  const concern = CONCERNS.find((c) => c.id === q.concern)?.label;
  const lines: string[] = [];
  lines.push(q.name.trim() ? `Hi Bob! This is ${q.name.trim()}. I'd like a mobile detailing quote.` : "Hi Bob! I'd like a mobile detailing quote.");
  lines.push("");
  const add = (label: string, value: string | undefined) => {
    if (value && value.trim()) lines.push(`${label}: ${value.trim()}`);
  };
  add("Vehicle", vehicle);
  add("Make and model", q.makeModel);
  add("Main concern", concern);
  add("Location", q.location);
  add("Preferred service", q.service);
  add("Preferred days or times", q.times);
  add("Vehicle condition", q.condition);
  add("Additional details", q.notes);
  if (q.recurring) lines.push("I'm interested in recurring service.");
  lines.push("");
  lines.push("Could you let me know your pricing and availability?");
  return lines.join("\n");
}

export interface PartnerState {
  org: string;
  location: string;
  type: string;
  arrangement: string;
  timeframe: string;
  notes: string;
}

export function validatePartner(p: PartnerState) {
  const e: Partial<Record<"org" | "location" | "type", string>> = {};
  if (!p.org.trim()) e.org = "Enter the community or business name.";
  if (!p.location.trim()) e.location = "Enter the city or location.";
  if (!p.type.trim()) e.type = "Choose the type of property.";
  return e;
}

export function buildPartnerMessage(p: PartnerState): string {
  const lines = ["Hi Bob! I'd like to explore an on-site mobile detailing arrangement.", ""];
  const add = (label: string, v: string) => {
    if (v.trim()) lines.push(`${label}: ${v.trim()}`);
  };
  add("Community or business", p.org);
  add("Location", p.location);
  add("Type of property", p.type);
  add("Preferred arrangement", p.arrangement);
  add("Timeframe", p.timeframe);
  add("Notes", p.notes);
  lines.push("", "Could we set up a time to talk about what might work?");
  return lines.join("\n");
}
