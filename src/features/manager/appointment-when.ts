import { formatLocalDateShort } from "@/features/scheduling/format";

/** Days between two YYYY-MM-DD dates (UTC noon, so no daylight-saving drift). */
function daysBetween(a: string, b: string): number {
  const ms = (d: string) => Date.parse(`${d}T12:00:00Z`);
  return Math.round((ms(b) - ms(a)) / 86_400_000);
}

/**
 * "Sat, Dec 12" for an appointment's Georgia date, with the year added ("Tue, Jan 5, 2027") when it is in
 * another year than today or far enough away (about five months or more) that the year is not obvious.
 * `today` is the Georgia date (YYYY-MM-DD). Used wherever an appointment shows outside a single-day group,
 * for example on a customer's record.
 */
export function appointmentDateText(localDate: string, today: string): string {
  const short = formatLocalDateShort(localDate);
  const year = localDate.slice(0, 4);
  const far = Math.abs(daysBetween(today, localDate)) >= 150;
  return year !== today.slice(0, 4) || far ? `${short}, ${year}` : short;
}
