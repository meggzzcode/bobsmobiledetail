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
/**
 * Characters stripped from the START and END of an organization name (together with whitespace).
 * worker/migrations/0005_settings_schema.sql uses the SAME set in its backfill (SQL `trim(x, set)`),
 * and worker/test/org-norm.test.ts proves the two agree. Change both together, never one.
 */
export const ORG_STRIP_CHARS = ` .,;:!?"'()[]{}-_/\\|*“”‘’`;
const ORG_STRIP = new Set(ORG_STRIP_CHARS);
/** ASCII-only lowercase: SQLite's lower() is ASCII-only too, so SQL and TypeScript stay identical. */
const asciiLower = (s: string) =>
  s.replace(/[A-Z]/g, (c) => String.fromCharCode(c.charCodeAt(0) + 32));

/**
 * Organization names compare ignoring ASCII case, ALL whitespace (spaces, tabs, newlines, NBSP and the
 * other Unicode space characters, collapsed to one space) and punctuation around the name
 * ("  ACME  Auto,  " === "acme auto" === "(Acme Auto)" with a non-breaking space). Punctuation INSIDE the name is kept.
 */
export const normalizeOrg = (v: string): string => {
  const s = asciiLower(v).replace(/\s+/g, " ");
  let a = 0;
  let b = s.length;
  while (a < b && ORG_STRIP.has(s[a]!)) a++;
  while (b > a && ORG_STRIP.has(s[b - 1]!)) b--;
  return s.slice(a, b);
};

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
