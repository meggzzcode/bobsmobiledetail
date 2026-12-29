import { SHOW_VISITS } from "@/config/manager";
import type { Schedule } from "@/features/scheduling";
import { extraName } from "@/content";
import { TZ } from "@/shared/scheduling";
import { formatLocalDateShort } from "@/features/scheduling";
import type { Appointment, VisitWithAppointments } from "@/shared/scheduling-types";
import type { Inquiry } from "@/features/manager/types";

/** One row of a day's work: a private appointment, blocked time, or a whole community visit. */
export type AgendaItem =
  | {
      key: string;
      startAt: string;
      localDate: string;
      kind: "private" | "block";
      appt: Appointment;
    }
  | {
      key: string;
      startAt: string;
      localDate: string;
      kind: "visit";
      visit: VisitWithAppointments;
    };

/** Visits that are not happening are not part of the day's work (they show under "needs attention"). */
export const visitIsWork = (v: VisitWithAppointments) =>
  v.status !== "closed" && v.status !== "draft";

export function buildAgenda(s: Schedule | undefined, date?: string): AgendaItem[] {
  if (!s) return [];
  const items: AgendaItem[] = [
    ...s.appointments
      .filter((a) => a.kind !== "community" && a.status !== "canceled")
      .map((a) => ({
        key: a.id,
        startAt: a.startAt,
        localDate: a.localDate,
        kind: a.kind === "block" ? ("block" as const) : ("private" as const),
        appt: a,
      })),
    ...s.visits
      .filter((v) => SHOW_VISITS && visitIsWork(v))
      .map((v) => ({
        key: v.id,
        startAt: v.startAt,
        localDate: v.localDate,
        kind: "visit" as const,
        visit: v,
      })),
  ];
  return items
    .filter((i) => !date || i.localDate === date)
    .sort((a, b) => (a.startAt < b.startAt ? -1 : a.startAt > b.startAt ? 1 : 0));
}

/** Residents' requests that are still live (asked for, or confirmed/completed). */
export function visitCounts(v: VisitWithAppointments) {
  const confirmed = v.appointments.filter(
    (a) => a.status === "confirmed" || a.status === "completed",
  ).length;
  const requested = v.appointments.filter((a) => a.status === "requested").length;
  return { confirmed, requested };
}

export interface AddPrefill {
  inquiryId?: string;
  customerName?: string;
  phone?: string;
  vehicle?: string;
  service?: string;
  address?: string;
  date?: string;
  /** What the customer asked for on the website. A preference only, never an appointment. */
  preference?: { label: string; date: string };
  /** Private notes prefilled for the appointment (extras and the customer's own notes). */
  notes?: string;
  /**
   * AGREED amount (cents) prefilled from the owner's COMMUNICATED quote. It is an agreed appointment amount,
   * never revenue and never the website estimate.
   */
  agreedCents?: number | null;
  /** Wording for where the agreed amount came from, shown under the price field. */
  agreedNote?: string;
  /** The owner's saved DRAFT quote amount: offered as a one-tap choice, never applied silently. */
  draftQuoteCents?: number | null;
}

const MONTHS = [
  "january",
  "february",
  "march",
  "april",
  "may",
  "june",
  "july",
  "august",
  "september",
  "october",
  "november",
  "december",
];

/**
 * The day a customer asked for, as YYYY-MM-DD. Customer records keep it as the text the owner reads
 * ("Saturday, December 12, 2026"); a plain ISO date is accepted too. Anything else is "no preference".
 */
export function preferredDateIso(text: string): string | null {
  const t = text.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(t)) return t;
  const m = /([A-Za-z]+)\s+(\d{1,2}),?\s+(\d{4})/.exec(t);
  if (!m) return null;
  const mo = MONTHS.indexOf(m[1]!.toLowerCase());
  if (mo < 0) return null;
  return `${m[3]}-${String(mo + 1).padStart(2, "0")}-${m[2]!.padStart(2, "0")}`;
}

/** Everything useful from a customer record, so the owner types as little as possible. */
export function prefillFromInquiry(i: Inquiry, today: string): AddPrefill {
  const base: AddPrefill = {
    inquiryId: i.id,
    customerName: i.name || (i.kind === "partnership" ? i.org : ""),
    phone: i.phone,
  };
  if (i.kind !== "quote") return base;
  const prefDate = preferredDateIso(i.preferredDate);
  const pref =
    prefDate && prefDate >= today
      ? {
          date: prefDate,
          label: [formatLocalDateShort(prefDate), i.preferredTime.split(" — ")[0]]
            .filter(Boolean)
            .join(", "),
        }
      : undefined;
  const notes = [
    i.extraIds?.length || i.pricing?.extras.length
      ? `Extras: ${(i.pricing?.extras.map((e) => e.name) ?? i.extraIds?.map(extraName) ?? []).join(", ")}.`
      : "",
    i.notes.trim() ? `Customer notes: ${i.notes.trim()}` : "",
  ]
    .filter(Boolean)
    .join(" ")
    .slice(0, 500);
  return {
    ...base,
    vehicle: i.makeModel || i.vehicle,
    service: i.service,
    address: i.location,
    ...(notes ? { notes } : {}),
    ...(pref ? { preference: pref } : {}),
  };
}

/** "Good morning" / "Good afternoon" / "Good evening" by the hour in Georgia. */
export function greeting(now: Date): string {
  const hour = Number(
    new Intl.DateTimeFormat("en-US", { timeZone: TZ, hour: "numeric", hourCycle: "h23" }).format(
      now,
    ),
  );
  return hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";
}
