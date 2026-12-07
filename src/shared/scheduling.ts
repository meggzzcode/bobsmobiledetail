/**
 * Pure scheduling logic shared by the Worker, the demo store and the UI. No I/O, no dependencies.
 * All instants are UTC ISO strings with milliseconds ("2026-12-11T17:00:00.000Z") so they compare correctly
 * as plain strings in SQL. "Local" means America/New_York (Georgia). DST: a wall-clock time that does not
 * exist (spring forward) or occurs twice (fall back) is rejected rather than guessed.
 */
export const TZ = "America/New_York";

export class SchedulingError extends Error {
  constructor(
    public code:
      | "invalid_time"
      | "nonexistent_time"
      | "ambiguous_time"
      | "invalid_duration"
      | "invalid_window"
      | "no_slots",
    message: string,
  ) {
    super(message);
  }
}

const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const TIME_RE = /^([01]\d|2[0-3]):([0-5]\d)$/;

const fmt = new Intl.DateTimeFormat("en-CA", {
  timeZone: TZ,
  hourCycle: "h23",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
});

export interface LocalParts {
  date: string; // YYYY-MM-DD
  time: string; // HH:MM
  minutes: number; // minutes since local midnight
}

export function utcToLocal(iso: string): LocalParts {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) throw new SchedulingError("invalid_time", "Not a valid time.");
  const p: Record<string, string> = {};
  for (const x of fmt.formatToParts(d)) p[x.type] = x.value;
  const { year, month, day, hour, minute } = p as Record<
    "year" | "month" | "day" | "hour" | "minute",
    string
  >;
  const time = `${hour}:${minute}`;
  return {
    date: `${year}-${month}-${day}`,
    time,
    minutes: Number(hour) * 60 + Number(minute),
  };
}

/** Local wall clock (date + HH:MM, Georgia) to a UTC instant. Throws on invalid/nonexistent/ambiguous. */
export function localToUtc(date: string, time: string): string {
  const dm = DATE_RE.exec(date);
  const tm = TIME_RE.exec(time);
  if (!dm || !tm) throw new SchedulingError("invalid_time", "Enter a valid date and time.");
  const [y, mo, d] = [Number(dm[1]), Number(dm[2]), Number(dm[3])];
  const [h, mi] = [Number(tm[1]), Number(tm[2])];
  const check = new Date(Date.UTC(y, mo - 1, d));
  if (check.getUTCFullYear() !== y || check.getUTCMonth() !== mo - 1 || check.getUTCDate() !== d)
    throw new SchedulingError("invalid_time", "That date does not exist.");
  const guess = Date.UTC(y, mo - 1, d, h, mi);
  const want = `${date} ${time}`;
  const hits: number[] = [];
  for (const offsetHours of [4, 5]) {
    const t = guess + offsetHours * 3600_000;
    const l = utcToLocal(new Date(t).toISOString());
    if (`${l.date} ${l.time}` === want) hits.push(t);
  }
  if (hits.length === 0)
    throw new SchedulingError(
      "nonexistent_time",
      "That time does not exist on that date (clocks change).",
    );
  if (hits.length === 2)
    throw new SchedulingError(
      "ambiguous_time",
      "That time happens twice on that date (clocks change).",
    );
  return new Date(hits[0]!).toISOString();
}

export const addMinutes = (iso: string, minutes: number): string =>
  new Date(new Date(iso).getTime() + minutes * 60_000).toISOString();

export const minutesBetween = (a: string, b: string): number =>
  Math.round((new Date(b).getTime() - new Date(a).getTime()) / 60_000);

/** Half-open intervals: [aStart,aEnd) vs [bStart,bEnd). Touching ends do NOT overlap. */
export function intervalsOverlap(
  aStart: string,
  aEnd: string,
  bStart: string,
  bEnd: string,
): boolean {
  return aStart < bEnd && bStart < aEnd;
}

export interface SlotConfig {
  durationMin: number; // service time shown to residents
  bufferMin: number; // internal gap after each service (not required after the last one)
  setupMin: number; // inside the property window, before the first slot
  packMin: number; // inside the property window, after the last slot
}

export interface Slot {
  index: number;
  startAt: string;
  endAt: string;
}

export const LIMITS = {
  durationMin: { min: 10, max: 480 },
  bufferMin: { min: 0, max: 120 },
  setupMin: { min: 0, max: 180 },
  packMin: { min: 0, max: 180 },
  maxSlots: 24,
  maxWindowMin: 12 * 60,
} as const;

function intIn(n: number, r: { min: number; max: number }): boolean {
  return Number.isInteger(n) && n >= r.min && n <= r.max;
}

/**
 * Full appointment blocks that fit entirely inside [windowStart + setup, windowEnd - pack].
 * Example: 12:00-16:00, 45 min service, 15 min buffer, no setup/pack => 12:00, 13:00, 14:00, 15:00.
 */
export function generateSlots(windowStartAt: string, windowEndAt: string, cfg: SlotConfig): Slot[] {
  if (!intIn(cfg.durationMin, LIMITS.durationMin))
    throw new SchedulingError(
      "invalid_duration",
      "Choose a service length between 10 minutes and 8 hours.",
    );
  if (
    !intIn(cfg.bufferMin, LIMITS.bufferMin) ||
    !intIn(cfg.setupMin, LIMITS.setupMin) ||
    !intIn(cfg.packMin, LIMITS.packMin)
  )
    throw new SchedulingError(
      "invalid_duration",
      "Buffer, setup and packing times are out of range.",
    );
  const total = minutesBetween(windowStartAt, windowEndAt);
  if (!(total > 0) || total > LIMITS.maxWindowMin)
    throw new SchedulingError(
      "invalid_window",
      "The visit must end after it starts and last at most 12 hours.",
    );
  const first = addMinutes(windowStartAt, cfg.setupMin);
  const lastEnd = addMinutes(windowEndAt, -cfg.packMin);
  const out: Slot[] = [];
  let start = first;
  while (out.length < LIMITS.maxSlots) {
    const end = addMinutes(start, cfg.durationMin);
    if (end > lastEnd) break;
    out.push({ index: out.length, startAt: start, endAt: end });
    start = addMinutes(start, cfg.durationMin + cfg.bufferMin);
  }
  if (out.length === 0)
    throw new SchedulingError("no_slots", "No full appointment fits in that time window.");
  return out;
}

/** Deadline must be a real instant before the visit starts and not in the past (relative to `now`). */
export function validDeadline(deadlineAt: string, visitStartAt: string, now: string): boolean {
  return deadlineAt > now && deadlineAt < visitStartAt;
}

export const nowIso = (d: Date = new Date()): string => d.toISOString();

/** Georgia-local calendar day [startUtc, endUtc) for a YYYY-MM-DD date (handles 23/25-hour days). */
export function localDayRange(date: string): { startAt: string; endAt: string } {
  const startAt = localToUtc(date, "00:00");
  const next = new Date(
    Date.UTC(Number(date.slice(0, 4)), Number(date.slice(5, 7)) - 1, Number(date.slice(8, 10)) + 1),
  );
  const nd = next.toISOString().slice(0, 10);
  return { startAt, endAt: localToUtc(nd, "00:00") };
}
