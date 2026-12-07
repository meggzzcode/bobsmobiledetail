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

/** The three Growth views, one static page: /manager/growth/?section=… (no section = the overview). */
export type GrowthSection = "partnerships" | "find" | "promote";
export const GROWTH_SECTIONS: GrowthSection[] = ["partnerships", "find", "promote"];
export type PromoteIntent = "visit" | "flyer" | "link" | "qr" | "review" | "referral";
export const PROMOTE_INTENTS: PromoteIntent[] = [
  "visit",
  "flyer",
  "link",
  "qr",
  "review",
  "referral",
];

export interface GrowthSearch {
  section?: GrowthSection;
  partner?: string;
  visit?: string;
  intent?: PromoteIntent;
}

/** Search validator for /manager/growth: keeps well-formed values, drops anything else. */
export function growthSearch(s: Record<string, unknown>): GrowthSearch {
  const out: GrowthSearch = {};
  const section = GROWTH_SECTIONS.find((x) => x === s["section"]);
  if (section) out.section = section;
  const partner = opaqueIdParam(s["partner"]);
  if (partner) out.partner = partner;
  const visit = opaqueIdParam(s["visit"]);
  if (visit) out.visit = visit;
  const intent = PROMOTE_INTENTS.find((x) => x === s["intent"]);
  if (intent) out.intent = intent;
  return out;
}

/** Link to one Growth view (or the overview when no section is given). */
export const growthLink = (section?: GrowthSection, extra: Omit<GrowthSearch, "section"> = {}) => ({
  to: "/manager/growth" as const,
  search: section ? { section, ...extra } : {},
});
