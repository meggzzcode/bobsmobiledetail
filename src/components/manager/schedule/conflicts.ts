import type { Schedule } from "@/features/scheduling";
import { formatTimeRange } from "@/features/scheduling";
import { intervalsOverlap, localToUtc } from "@/shared/scheduling";
import { addToTime, toMin } from "./time";

export interface Clash {
  /** "Jamie Sample, 9:00 AM – 11:00 AM" */
  text: string;
  startAt: string;
  endAt: string;
}

const OCCUPYING = ["requested", "confirmed", "completed"];
const VISIT_ACTIVE = ["proposed", "confirmed", "completed"];

/**
 * Work already on the schedule that overlaps a local date and start/end. Mirrors the rule the server enforces
 * (the server stays the authority); this only lets the form say WHO the time clashes with before saving.
 */
export function findClashes(
  s: Schedule | undefined,
  date: string,
  start: string,
  end: string,
  ignoreApptId?: string,
): Clash[] {
  if (!s) return [];
  let a: string;
  let b: string;
  try {
    a = localToUtc(date, start);
    b = localToUtc(date, end);
  } catch {
    return [];
  }
  if (!(b > a)) return [];
  const out: Clash[] = [];
  for (const x of s.appointments) {
    if (x.kind === "community" || x.id === ignoreApptId || !OCCUPYING.includes(x.status)) continue;
    if (!intervalsOverlap(a, b, x.startAt, x.endAt)) continue;
    const who = x.kind === "block" ? "Blocked time" : x.customerName || "Another appointment";
    out.push({
      text: `${who}, ${formatTimeRange(x.startAt, x.endAt)}`,
      startAt: x.startAt,
      endAt: x.endAt,
    });
  }
  for (const v of s.visits) {
    if (!VISIT_ACTIVE.includes(v.status)) continue;
    if (!intervalsOverlap(a, b, v.startAt, v.endAt)) continue;
    out.push({
      text: `Community visit, ${formatTimeRange(v.startAt, v.endAt)}`,
      startAt: v.startAt,
      endAt: v.endAt,
    });
  }
  return out.sort((p, q) => p.startAt.localeCompare(q.startAt));
}

/**
 * The first start time (on the half hour, 07:00 to 18:00) at or after `from` where `length` minutes are free.
 * Null when the day has no such gap.
 */
export function nextFreeStart(
  s: Schedule | undefined,
  date: string,
  from: string,
  length: number,
  ignoreApptId?: string,
): string | null {
  if (!s) return null;
  const first = Math.max(7 * 60, Math.ceil(toMin(from) / 30) * 30);
  for (let m = first; m <= 18 * 60; m += 30) {
    const st = `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
    const en = addToTime(st, length);
    if (!en) return null;
    if (findClashes(s, date, st, en, ignoreApptId).length === 0) return st;
  }
  return null;
}
