/**
 * Georgia calendar date helpers with no dependencies.
 *
 * Kept apart from `inquiry.ts` (which builds the zod schemas) so that code which only needs
 * "today in Georgia", such as the content layer every public page loads, does not drag the
 * validation library into the first page load. `inquiry.ts` re-exports both names.
 */
export const GEORGIA_TZ = "America/New_York";

export function todayInGeorgia(now: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: GEORGIA_TZ,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}
