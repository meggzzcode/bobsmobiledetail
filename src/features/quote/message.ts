import {
  EMAIL_RE,
  isValidPhone as sharedIsValidPhone,
  latestPreferredDate,
} from "@/shared/inquiry";
import { CONCERNS, VEHICLES } from "./options";

export interface QuoteState {
  // A — vehicle
  vehicle: string;
  concern: string;
  location: string;
  // B — contact
  firstName: string;
  phone: string;
  email: string;
  // C — appointment preference (optional)
  date: string; // YYYY-MM-DD in Georgia local time, or ""
  time: string; // time-window id, or ""
  flexibleDates: boolean;
  // D — additional details (optional)
  makeModel: string;
  service: string; // service display name, already resolved
  condition: string;
  notes: string;
  recurring: boolean;
}

export const EMPTY_QUOTE: QuoteState = {
  vehicle: "",
  concern: "",
  location: "",
  firstName: "",
  phone: "",
  email: "",
  date: "",
  time: "",
  flexibleDates: false,
  makeModel: "",
  service: "",
  condition: "",
  notes: "",
  recurring: false,
};

export type QuoteField =
  "vehicle" | "concern" | "location" | "firstName" | "phone" | "email" | "date";
export type QuoteErrors = Partial<Record<QuoteField, string>>;
export type TimeWindow = { id: string; label: string; range: string };

export const GEORGIA_TZ = "America/New_York";

/** Today's date (YYYY-MM-DD) in Georgia, regardless of the visitor's own time zone. */
export function todayInGeorgia(now: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: GEORGIA_TZ,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}

export function isoToLocalDate(iso: string): Date | undefined {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!m) return undefined;
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const da = Number(m[3]);
  const d = new Date(y, mo - 1, da);
  // `new Date` silently rolls Feb 31 into March: accept only dates that survive a round trip.
  if (d.getFullYear() !== y || d.getMonth() !== mo - 1 || d.getDate() !== da) return undefined;
  return d;
}

export function localDateToIso(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export function formatPreferredDate(iso: string): string {
  const d = isoToLocalDate(iso);
  return d
    ? d.toLocaleDateString("en-US", {
        weekday: "long",
        month: "long",
        day: "numeric",
        year: "numeric",
      })
    : "";
}

/**
 * The phone and email rules are the Worker's own (src/shared/inquiry.ts), re-exported so the form can never
 * accept a value the server will refuse, or refuse one it accepts.
 */
export const isValidPhone = sharedIsValidPhone;
export const isValidEmail = (v: string): boolean => EMAIL_RE.test(v.trim());

export function validateQuote(q: QuoteState, today: string = todayInGeorgia()): QuoteErrors {
  const e: QuoteErrors = {};
  if (!VEHICLES.some((v) => v.id === q.vehicle)) e.vehicle = "Choose your vehicle type.";
  if (!CONCERNS.some((c) => c.id === q.concern))
    e.concern = "Choose what needs the most attention.";
  if (!q.location.trim()) e.location = "Enter your city or ZIP code.";
  if (!q.firstName.trim()) e.firstName = "Enter your first name.";
  if (!q.phone.trim()) e.phone = "Enter your phone number.";
  else if (!isValidPhone(q.phone)) e.phone = "Enter a 10-digit phone number, e.g. (770) 555-0123.";
  if (!q.email.trim()) e.email = "Enter your email address.";
  else if (!isValidEmail(q.email)) e.email = "Enter an email address like name@example.com.";
  if (q.date && (!isoToLocalDate(q.date) || q.date < today || q.date > latestPreferredDate()))
    e.date = "Choose today or a future date.";
  return e;
}

function timeLabel(id: string, windows: TimeWindow[]): string {
  const w = windows.find((x) => x.id === id);
  return w ? `${w.label} — ${w.range}` : "";
}

/** Ordered label/value pairs of everything the customer filled in; blank optional fields are omitted. */
export function quoteSummary(q: QuoteState, windows: TimeWindow[]): [string, string][] {
  const rows: [string, string][] = [];
  const add = (label: string, v: string | undefined) => {
    if (v && v.trim()) rows.push([label, v.trim()]);
  };
  add("Name", q.firstName);
  add("Phone", q.phone);
  add("Email", q.email);
  add("Vehicle type", VEHICLES.find((v) => v.id === q.vehicle)?.label);
  add("Make and model", q.makeModel);
  add("Main cleaning concern", CONCERNS.find((c) => c.id === q.concern)?.label);
  add("Preferred service", q.service);
  add("City or ZIP code", q.location);
  add("Vehicle condition", q.condition);
  add("Preferred date", formatPreferredDate(q.date));
  add("Preferred time", timeLabel(q.time, windows));
  if (q.flexibleDates) rows.push(["Flexible dates", "Yes"]);
  if (q.recurring) rows.push(["Recurring service interest", "Yes"]);
  add("Additional notes", q.notes);
  return rows;
}

export interface QuoteEmail {
  to: string;
  /** The customer's address — for the delivery service's Reply-To header, never the sender. */
  replyTo: string;
  subject: string;
  body: string;
}

/** Structured email for Bob. Only populated optional fields appear; empty sections are dropped. */
export function buildQuoteEmail(q: QuoteState, to: string, windows: TimeWindow[]): QuoteEmail {
  const vehicle = VEHICLES.find((v) => v.id === q.vehicle)?.label ?? "";
  const concern = CONCERNS.find((c) => c.id === q.concern)?.label ?? "";
  const section = (title: string, rows: [string, string | undefined][]) => {
    const kept = rows.filter((r): r is [string, string] => !!r[1] && !!r[1].trim());
    return kept.length ? [title, ...kept.map(([l, v]) => `${l}: ${v.trim()}`), ""] : [];
  };
  const lines = [
    "NEW DETAILING QUOTE REQUEST",
    "",
    ...section("CUSTOMER INFORMATION", [
      ["Name", q.firstName],
      ["Phone", q.phone],
      ["Email", q.email],
    ]),
    ...section("VEHICLE INFORMATION", [
      ["Vehicle type", vehicle],
      ["Make and model", q.makeModel],
      ["Main cleaning concern", concern],
      ["Preferred service", q.service],
      ["Vehicle condition", q.condition],
    ]),
    ...section("SERVICE LOCATION", [["City or ZIP code", q.location]]),
    ...section("APPOINTMENT PREFERENCE", [
      ["Preferred date", formatPreferredDate(q.date)],
      ["Preferred time", timeLabel(q.time, windows)],
      ["Flexible dates", q.flexibleDates ? "Yes" : ""],
    ]),
    ...section("ADDITIONAL INFORMATION", [
      ["Recurring service interest", q.recurring ? "Yes" : ""],
      ["Notes", q.notes],
    ]),
    "NEXT ACTION",
    "Contact the customer to confirm the service, pricing, availability and appointment.",
  ];
  return {
    to,
    replyTo: q.email.trim(),
    subject: `New detailing quote request — ${q.firstName.trim()} | ${vehicle}`,
    body: lines.join("\n"),
  };
}

export interface PartnerState {
  name: string;
  phone: string;
  email: string;
  org: string;
  location: string;
  type: string;
  arrangement: string;
  timeframe: string;
  interest: string;
  notes: string;
}

export function validatePartner(p: PartnerState) {
  const e: Partial<Record<"name" | "phone" | "email" | "org" | "location", string>> = {};
  if (!p.name.trim()) e.name = "Enter your name.";
  if (!p.phone.trim()) e.phone = "Enter your phone number.";
  else if (!isValidPhone(p.phone)) e.phone = "Enter a 10-digit phone number, e.g. (770) 555-0123.";
  if (!p.email.trim()) e.email = "Enter your email address.";
  else if (!isValidEmail(p.email)) e.email = "Enter an email address like name@example.com.";
  if (!p.org.trim()) e.org = "Enter the community or business name.";
  if (!p.location.trim()) e.location = "Enter the city or location.";
  return e;
}

/** Structured partnership email for Bob; only populated fields appear. */
export function buildPartnerEmail(p: PartnerState, to: string): QuoteEmail {
  const lines = ["NEW PARTNERSHIP INQUIRY", "", "CONTACT"];
  const add = (label: string, v: string) => {
    if (v.trim()) lines.push(`${label}: ${v.trim()}`);
  };
  add("Name", p.name);
  add("Phone", p.phone);
  add("Email", p.email);
  lines.push("", "PROPERTY");
  add("Community or business", p.org);
  add("Location", p.location);
  add("Type of property", p.type);
  add("Preferred arrangement", p.arrangement);
  add("Timeframe", p.timeframe);
  add("Estimated interest", p.interest);
  add("Notes", p.notes);
  lines.push(
    "",
    "NEXT ACTION",
    "Contact them to discuss what an on-site arrangement could look like.",
  );
  return {
    to,
    replyTo: p.email.trim(),
    subject: `New partnership inquiry — ${p.org.trim()}${p.type.trim() ? ` | ${p.type.trim()}` : ""}`,
    body: lines.join("\n"),
  };
}

/** The text a visitor sends from "Text a photo": plain, no personal details, they attach the photo themselves. */
export const QUOTE_TEXT = "Hi Bob, I would like to book a cleaning. Here is a photo of my vehicle.";
