import type { AgendaItem } from "@/components/manager/schedule/agenda";
import { normalizePhone } from "@/shared/normalize";

const endMs = (it: AgendaItem): number =>
  Date.parse(it.kind === "visit" ? it.visit.endAt : it.appt.endAt);

/** Work that can still be "next": a confirmed private appointment, or a community visit that is on. */
const isLive = (it: AgendaItem): boolean =>
  it.kind === "private"
    ? it.appt.status === "confirmed"
    : it.kind === "visit"
      ? it.visit.status === "confirmed" || it.visit.status === "proposed"
      : false;

export interface TodaySplit {
  /** The next job that has not finished (in progress counts), or null. */
  next: AgendaItem | null;
  /** Everything still to come after it (blocked time included), in time order. */
  later: AgendaItem[];
  /** Done, passed or not happening, in time order. */
  earlier: AgendaItem[];
}

/**
 * Splits one day's agenda for Manager Home: ONE next job to show in full, the rest to scan as compact rows.
 * `agenda` is already in time order (buildAgenda). `nowMs` is the current instant.
 */
export function splitToday(agenda: AgendaItem[], nowMs: number): TodaySplit {
  const next = agenda.find((it) => isLive(it) && endMs(it) > nowMs) ?? null;
  const later: AgendaItem[] = [];
  const earlier: AgendaItem[] = [];
  for (const it of agenda) {
    if (it === next) continue;
    const upcoming = endMs(it) > nowMs && (isLive(it) || it.kind === "block");
    (upcoming ? later : earlier).push(it);
  }
  return { next, later, earlier };
}

/** "(770) 555-0142" for a 10-digit US number in any common format; anything else is returned as typed. */
export function formatPhone(v: string): string {
  const d = normalizePhone(v);
  return d.length === 10 ? `(${d.slice(0, 3)}) ${d.slice(3, 6)}-${d.slice(6)}` : v.trim();
}
