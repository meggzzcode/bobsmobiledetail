/**
 * Owner-only detail pages that cannot be prerendered one id at a time on static hosting.
 * Each is ONE static page; the opaque record id travels in the query string (?id= / ?partnerId=),
 * exactly like the live inquiry page /manager/inquiry/?id=. Ids are codes (Q-7K3M9XQA, V-…,
 * visit-demo-3), never names, phones or emails.
 */
export const OPAQUE_ID = /^[A-Za-z0-9_-]{1,64}$/;

/** Search validator: keeps a well-formed opaque id, drops anything else. */
export function opaqueIdParam(raw: unknown): string | undefined {
  return typeof raw === "string" && OPAQUE_ID.test(raw) ? raw : undefined;
}

/** Spread into `<Link {...partnerLink(id)}>` / `navigate(...)`. */
export const partnerLink = (id: string) => ({ to: "/manager/partner" as const, search: { id } });
export const visitLink = (id: string) => ({ to: "/manager/visit" as const, search: { id } });
export const newVisitLink = (partnerId: string) => ({
  to: "/manager/visit-new" as const,
  search: { partnerId },
});
