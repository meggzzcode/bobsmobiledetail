/**
 * Partner quote-link code: 10 characters from an alphabet without look-alikes (no I, L, O, 0, 1).
 *
 * Dependency-free so the public routes (which read `?ref=` and build community links) do not load
 * the validation schemas in `inquiry.ts`, which re-exports this name.
 */
export const PARTNER_CODE_RE = /^[ABCDEFGHJKMNPQRSTUVWXYZ2-9]{10}$/;

/** A partner quote-link code from the page address, or undefined unless it is well-formed. */
export function cleanPartnerRef(v: unknown): string | undefined {
  return typeof v === "string" && PARTNER_CODE_RE.test(v) ? v : undefined;
}
