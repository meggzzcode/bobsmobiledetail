/**
 * Normalization + search-term parsing shared by the Worker (SQL) and the demo store (in memory),
 * so both match customers identically.
 */

/** Digits only, with a leading US country code "1" removed (so "+1 770 555 0100" === "(770) 555-0100"). */
export function normalizePhone(v: string): string {
  const d = v.replace(/\D/g, "");
  return d.length === 11 && d.startsWith("1") ? d.slice(1) : d;
}
export const normalizeEmail = (v: string): string => v.trim().toLowerCase();
/** Organization names compare ignoring case and repeated/leading/trailing whitespace. */
export const normalizeOrg = (v: string): string => v.trim().replace(/\s+/g, " ").toLowerCase();

/** Escapes LIKE wildcards; pair with `ESCAPE '\'`. */
export const escapeLike = (s: string): string => s.replace(/[\\%_]/g, "\\$&");

export const MAX_SEARCH_LENGTH = 80;
const MAX_TOKENS = 5;

export interface SearchGroup {
  /** Lowercased text matched against name, email, reference and organization. */
  text: string;
  /** Normalized digits matched against the stored normalized phone (null = not phone-like). */
  phone: string | null;
}

/**
 * A query becomes AND-ed groups; each group matches if ANY field matches.
 * Phone-looking queries (digits and ( ) + . - space only, 3+ digits) are one group so that
 * "(770) 555-0100", "770.555.0100" and "+1 770 555 0100" all find the same customer.
 * Everything else is split into words so "sam dallas" needs both words.
 */
export function searchGroups(q: string): SearchGroup[] {
  const text = q.trim().replace(/\s+/g, " ").slice(0, MAX_SEARCH_LENGTH).toLowerCase();
  if (!text) return [];
  if (/^[\d\s()+.-]+$/.test(text)) {
    const phone = normalizePhone(text);
    if (phone.length >= 3) return [{ text, phone }];
  }
  return text
    .split(" ")
    .slice(0, MAX_TOKENS)
    .map((t) => ({ text: t, phone: null }));
}

/** Completion details limits (shared by the Worker, the demo store and the form). */
export const MAX_AMOUNT_DOLLARS = 100_000;
export const MIN_COMPLETION_DATE = "2020-01-01";
