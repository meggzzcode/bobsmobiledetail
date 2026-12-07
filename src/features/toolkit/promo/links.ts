/**
 * Links for promotional material. They use the configured public site address (VITE_SITE_URL) and
 * never a staging or preview address: a link that is not final is marked, and printing or downloading
 * material with it is not offered.
 */
import { APP_ENV } from "@/config/demo";
import { SITE_URL } from "@/config/runtime";

export type OriginProblem = "missing" | "not_https" | "staging" | "preview_build";
export interface PromoOrigin {
  origin: string;
  final: boolean;
  problem: OriginProblem | null;
}

const NON_FINAL_HOST =
  /(^|\.)(localhost|local|test|invalid)$|^127\.|^10\.|^192\.168\.|staging|preview|\.pages\.dev$|\.workers\.dev$|\.lovable\.(app|dev)$|\.lovableproject\.com$|\.netlify\.app$|\.vercel\.app$|\.ngrok/i;

/** Pure: decides whether `siteUrl` is a final public address for the given environment. */
export function resolvePromoOrigin(
  siteUrl: string,
  env: "demo" | "staging" | "production" = "production",
): PromoOrigin {
  const raw = siteUrl.trim().replace(/\/+$/, "");
  if (!raw) return { origin: "", final: false, problem: "missing" };
  let u: URL;
  try {
    u = new URL(raw);
  } catch {
    return { origin: "", final: false, problem: "missing" };
  }
  if (u.protocol !== "https:") return { origin: u.origin, final: false, problem: "not_https" };
  if (NON_FINAL_HOST.test(u.hostname))
    return { origin: u.origin, final: false, problem: "staging" };
  if (env === "staging") return { origin: u.origin, final: false, problem: "preview_build" };
  return { origin: u.origin, final: true, problem: null };
}

export const promoOrigin = (): PromoOrigin => resolvePromoOrigin(SITE_URL, APP_ENV);

export const PREVIEW_LINK_NOTE =
  "Preview link (not final). Your public website address is not set up yet, so this link will not work for customers. You can copy the wording, but printing and downloading are turned off until the real address is in place.";

/** Public page for a community. Matches the public routes (trailing slash is preserved). */
export const communityPath = (communityId: string): string =>
  `/community/${encodeURIComponent(communityId)}/`;
export const visitPath = (communityId: string, visitPublicId: string): string =>
  `/community/${encodeURIComponent(communityId)}/visit/${encodeURIComponent(visitPublicId)}/`;

export const communityUrl = (o: PromoOrigin, communityId: string): string =>
  `${o.origin}${communityPath(communityId)}`;
export const visitUrl = (o: PromoOrigin, communityId: string, visitPublicId: string): string =>
  `${o.origin}${visitPath(communityId, visitPublicId)}`;
/** A QR code may carry only a final absolute address. */
export const qrAllowed = (o: PromoOrigin): boolean => o.final;
