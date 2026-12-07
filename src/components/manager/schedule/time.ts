import { utcToLocal } from "@/shared/scheduling";

export const DURATIONS = [
  { min: 60, label: "1 hour" },
  { min: 90, label: "1½ hours" },
  { min: 120, label: "2 hours" },
  { min: 180, label: "3 hours" },
  { min: 240, label: "4 hours" },
] as const;

export const toMin = (t: string): number => {
  const [h, m] = t.split(":").map(Number) as [number, number];
  return h * 60 + m;
};
export const fromMin = (n: number): string =>
  `${String(Math.floor(n / 60)).padStart(2, "0")}:${String(n % 60).padStart(2, "0")}`;

const validTime = (t: string) => /^\d{2}:\d{2}$/.test(t);

/** `t` plus `minutes`, or null when the result would run past midnight. */
export function addToTime(t: string, minutes: number): string | null {
  if (!validTime(t)) return null;
  const n = toMin(t) + minutes;
  return n > 23 * 60 + 59 ? null : fromMin(n);
}
export const durationBetween = (start: string, end: string): number | null =>
  validTime(start) && validTime(end) ? toMin(end) - toMin(start) : null;

/** Georgia wall-clock "HH:MM" of an instant. */
export const clockOf = (iso: string): string => utcToLocal(iso).time;

/** "125", "$125.50" -> cents. "" -> null (unknown). Anything else -> "bad". */
export function dollarsToCents(s: string): number | null | "bad" {
  const t = s.trim().replace(/^\$/, "").replace(/,/g, "");
  if (!t) return null;
  if (!/^\d+(\.\d{1,2})?$/.test(t)) return "bad";
  const c = Math.round(Number(t) * 100);
  return c > 10_000_000 ? "bad" : c;
}
export const centsToDollars = (c: number | null | undefined): string =>
  c === null || c === undefined ? "" : (c / 100).toFixed(Number.isInteger(c / 100) ? 0 : 2);
