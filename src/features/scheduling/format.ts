/**
 * Pure display helpers for scheduling screens (no React, no I/O). Everything is Georgia local time
 * (America/New_York); instants are UTC ISO strings. Never expose internal ids: labels only.
 */
import { normalizePhone } from "@/shared/normalize";
import { TZ } from "@/shared/scheduling";
import type {
  Appointment,
  AppointmentStatus,
  PublicVisitStatus,
  ResidentStatusView,
  VisitStatus,
} from "@/shared/scheduling-types";

const timeFmt = new Intl.DateTimeFormat("en-US", {
  timeZone: TZ,
  hour: "numeric",
  minute: "2-digit",
});
/** Newer ICU builds put a narrow no-break space before AM/PM; normalize so output is stable. */
const clean = (s: string) => s.replace(/[\u202f\u00a0]/g, " ");

export function formatTime(iso: string): string {
  return clean(timeFmt.format(new Date(iso)));
}
/** "9:00 AM – 11:00 AM" */
export function formatTimeRange(startAt: string, endAt: string): string {
  return `${formatTime(startAt)} – ${formatTime(endAt)}`;
}

const dateParts = (date: string) => {
  const [y, m, d] = date.split("-").map(Number) as [number, number, number];
  return new Date(Date.UTC(y, m - 1, d, 12));
};
const longFmt = new Intl.DateTimeFormat("en-US", {
  timeZone: "UTC",
  weekday: "long",
  month: "long",
  day: "numeric",
  year: "numeric",
});
const shortFmt = new Intl.DateTimeFormat("en-US", {
  timeZone: "UTC",
  weekday: "short",
  month: "short",
  day: "numeric",
});
/** "Tuesday, December 8, 2026" for a YYYY-MM-DD local date. */
export const formatLocalDateLong = (date: string): string => longFmt.format(dateParts(date));
/** "Tue, Dec 8" */
export const formatLocalDateShort = (date: string): string => shortFmt.format(dateParts(date));

export function addDaysLocal(date: string, days: number): string {
  const d = dateParts(date);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}
/** The 7 dates (Sunday first) of the week containing `date`. */
export function weekDays(date: string): string[] {
  const dow = dateParts(date).getUTCDay();
  const start = addDaysLocal(date, -dow);
  return Array.from({ length: 7 }, (_, i) => addDaysLocal(start, i));
}
export const shiftWeek = (date: string, weeks: number): string => addDaysLocal(date, weeks * 7);
/** Today's Georgia date, YYYY-MM-DD. */
export function todayLocal(now: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: TZ,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}

/** "Tuesday, December 8, 2026 · 12:00 PM – 4:00 PM" */
export const visitHeadline = (v: { localDate: string; startAt: string; endAt: string }): string =>
  `${formatLocalDateLong(v.localDate)} · ${formatTimeRange(v.startAt, v.endAt)}`;

// ---- Labels ----
export const OWNER_VISIT_LABEL: Record<VisitStatus, string> = {
  draft: "Draft",
  proposed: "Proposed",
  confirmed: "Confirmed",
  completed: "Completed",
  closed: "Closed",
  canceled: "Canceled",
};
export const OWNER_APPOINTMENT_LABEL: Record<AppointmentStatus, string> = {
  requested: "Requested",
  confirmed: "Confirmed",
  completed: "Completed",
  canceled: "Canceled",
  not_proceeding: "Visit not proceeding",
};
/** What the resident sees for their own request. */
export const RESIDENT_APPOINTMENT_LABEL: Record<AppointmentStatus, string> = {
  requested: "Requested",
  confirmed: "Confirmed",
  completed: "Completed",
  canceled: "Canceled",
  not_proceeding: "Visit not proceeding",
};
export const RESIDENT_VISIT_LABEL: Record<PublicVisitStatus, string> = {
  proposed: "Requests open",
  confirmed: "Confirmed",
  completed: "Completed",
  closed: "Visit not proceeding",
  expired: "Visit not proceeding",
  canceled: "Canceled",
};
export const ownerVisitLabel = (s: VisitStatus): string => OWNER_VISIT_LABEL[s];
export const ownerAppointmentLabel = (s: AppointmentStatus): string => OWNER_APPOINTMENT_LABEL[s];
export const residentAppointmentLabel = (s: AppointmentStatus): string =>
  RESIDENT_APPOINTMENT_LABEL[s];
export const residentVisitLabel = (s: PublicVisitStatus): string => RESIDENT_VISIT_LABEL[s];

/** "$65" or "$65.50"; null/undefined => "" (unknown is never shown as $0). */
export function formatMoney(cents: number | null | undefined): string {
  if (cents === null || cents === undefined) return "";
  const d = cents / 100;
  return Number.isInteger(d) ? `$${d.toLocaleString("en-US")}` : `$${d.toFixed(2)}`;
}

// ---- Links ----
export const directionsUrl = (address: string): string =>
  `https://maps.apple.com/?q=${encodeURIComponent(address.trim())}`;
function dial(phone: string): string {
  const d = normalizePhone(phone);
  return d.length === 10 ? `+1${d}` : d;
}
export const telUrl = (phone: string): string => `tel:${dial(phone)}`;
export const smsUrl = (phone: string): string => `sms:${dial(phone)}`;

// ---- Calendar (.ics) ----
const esc = (s: string) =>
  s
    .replace(/\\/g, "\\\\")
    .replace(/;/g, "\\;")
    .replace(/,/g, "\\,")
    .replace(/\r\n|\r|\n/g, "\\n");
/** RFC 5545 content lines are folded at 75 octets (continuation lines start with a space). */
function fold(line: string): string {
  const enc = new TextEncoder();
  if (enc.encode(line).length <= 75) return line;
  const out: string[] = [];
  let cur = "";
  let bytes = 0;
  let limit = 75;
  for (const ch of line) {
    const n = enc.encode(ch).length;
    if (bytes + n > limit) {
      out.push(cur);
      cur = " ";
      bytes = 1;
      limit = 75;
    }
    cur += ch;
    bytes += n;
  }
  out.push(cur);
  return out.join("\r\n");
}
const utcStamp = (iso: string) => iso.replace(/[-:]/g, "").replace(/\.\d{3}/, "");

const NO_UPDATE_NOTE =
  "This calendar entry does not update automatically. If the time changes, check your appointment for the latest details.";

export type IcsSource =
  { kind: "owner"; appointment: Appointment } | { kind: "resident"; status: ResidentStatusView };

/**
 * One .ics event. Resident variant uses ONLY the public status details (no address beyond the public
 * arrival text, no other residents). Owner variant is for private appointments (address as location).
 */
export function calendarIcs(src: IcsSource, now: Date = new Date()): string {
  let uid: string;
  let title: string;
  let startAt: string;
  let endAt: string;
  let location = "";
  let desc: string[];
  if (src.kind === "resident") {
    const s = src.status;
    uid = `${s.ref}-${s.visitId}@bobsmobiledetail`;
    title = `${s.serviceName} (${s.communityName})`;
    startAt = s.startAt;
    endAt = s.endAt;
    desc = [`Reference ${s.ref}`];
    if (s.arrival) desc.push(`Arrival: ${s.arrival}`);
    if (s.contactPhone) desc.push(`Questions: ${s.contactPhone}`);
  } else {
    const a = src.appointment;
    uid = `${a.id}@bobsmobiledetail`;
    title = a.service ? `${a.service} - ${a.customerName}` : a.customerName || "Appointment";
    startAt = a.startAt;
    endAt = a.endAt;
    location = a.address;
    desc = [];
    if (a.vehicle) desc.push(`Vehicle: ${a.vehicle}`);
    if (a.phone) desc.push(`Phone: ${a.phone}`);
    if (a.notes) desc.push(a.notes);
  }
  desc.push(NO_UPDATE_NOTE);
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Bobs Mobile Detail//Scheduling//EN",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    "BEGIN:VEVENT",
    `UID:${uid}`,
    `DTSTAMP:${utcStamp(now.toISOString())}`,
    `DTSTART:${utcStamp(startAt)}`,
    `DTEND:${utcStamp(endAt)}`,
    `SUMMARY:${esc(title)}`,
    ...(location ? [`LOCATION:${esc(location)}`] : []),
    `DESCRIPTION:${esc(desc.join("\n"))}`,
    "END:VEVENT",
    "END:VCALENDAR",
  ];
  return lines.map(fold).join("\r\n") + "\r\n";
}
