/**
 * Public resident-facing URL shapes, in ONE place (pure, no React, no I/O).
 *
 *   /community/{communityId}/                   permanent community link
 *   /community/{communityId}/visit/{publicId}/  event link for one visit
 *   /community/status/#{token}                  private status link (token ONLY in the fragment)
 *   /request-quote/?ref=CODE                    partner quote link (CODE: PARTNER_CODE_RE)
 *
 * The Growth promo material (links, QR codes, flyers) builds these; the prerendered `/community/` shell
 * parses them (`parseCommunityPath`). Trailing slashes are optional when parsing. The static host answers
 * every extension-less /community/* path with the shell (see docs/COMMUNITY-LINKS.md).
 */
import { PARTNER_CODE_RE } from "./partner-code";

/** Ids are random url-safe strings. Anything else is "not found" without ever calling the API. */
export const PUBLIC_ID_RE = /^[A-Za-z0-9_-]{1,64}$/;
/** Resident status tokens (random, url-safe). Only ever read from the URL fragment. */
export const STATUS_TOKEN_RE = /^[A-Za-z0-9_-]{8,128}$/;

export type CommunityRoute =
  | { kind: "index" }
  | { kind: "community"; communityId: string }
  | { kind: "visit"; communityId: string; visitId: string }
  | { kind: "status" }
  | { kind: "not-found" };

const safeDecode = (s: string): string | null => {
  try {
    return decodeURIComponent(s);
  } catch {
    return null;
  }
};

/** `/community`, `/community/`, `/community/{id}`, `/community/{id}/visit/{visitId}`, `/community/status/`. */
export function parseCommunityPath(pathname: string): CommunityRoute {
  const clean = pathname.split(/[?#]/)[0] ?? "";
  const segs = clean.split("/").filter(Boolean).map(safeDecode);
  if (segs[0] !== "community") return { kind: "not-found" };
  const rest = segs.slice(1);
  if (rest.some((s) => s === null)) return { kind: "not-found" };
  const [a, b, c, ...extra] = rest as string[];
  if (a === undefined) return { kind: "index" };
  if (a === "status") return b === undefined ? { kind: "status" } : { kind: "not-found" };
  if (!PUBLIC_ID_RE.test(a)) return { kind: "not-found" };
  if (b === undefined) return { kind: "community", communityId: a };
  if (b === "visit" && c !== undefined && extra.length === 0 && PUBLIC_ID_RE.test(c))
    return { kind: "visit", communityId: a, visitId: c };
  return { kind: "not-found" };
}

/** Permanent community page (trailing slash preserved, matching the static route). */
export const communityPath = (communityId: string): string =>
  `/community/${encodeURIComponent(communityId)}/`;
/** Event page for one visit. */
export const visitPath = (communityId: string, visitPublicId: string): string =>
  `${communityPath(communityId)}visit/${encodeURIComponent(visitPublicId)}/`;
/** Private status link. The token lives ONLY in the fragment (browsers never send a fragment to a server). */
export const statusPath = (token: string): string => `/community/status/#${token}`;
/** Partner quote link; an invalid code yields the plain quote form (the form would drop it anyway). */
export const quotePath = (code?: string): string =>
  code && PARTNER_CODE_RE.test(code) ? `/request-quote/?ref=${code}` : "/request-quote/";
