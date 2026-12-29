/**
 * Cloudflare Pages `_redirects` rules for the static build.
 *
 * Community pages have dynamic URLs (/community/{communityId}/, /community/{communityId}/visit/{visitId}/,
 * /community/status/#token) that cannot be prerendered one by one. They are answered (status 200, a rewrite, not
 * a redirect) with the ONE prerendered shell page /community/index.html and the client router takes over.
 *
 * Why the rules are SHAPES and not `/community/*`:
 *  - A `_redirects` source cannot exclude file extensions, and Cloudflare documents that redirects are "always
 *    followed, regardless of whether or not an asset matches the incoming request". A splat rule would answer a
 *    missing `/community/typo.png` with the HTML shell and 200 (a successful HTML response for a missing image),
 *    and, if the platform applied rules before assets, could even shadow real files.
 *  - Placeholders (`:name`) match one path segment. Every rule below ends in `/` (the canonical generated links
 *    always do: `communityPath`, `visitPath`, `statusPath`), so a request for a FILE (`/community/typo.png`, any
 *    path whose last segment has no trailing slash) can never match a rule: it gets the real 404 page. Real
 *    files never live at a trailing-slash URL, so no rule can shadow an asset either.
 *  - Only the literal `/community/status` also works without the slash (a fixed word, never an asset name).
 *    A hand-trimmed `/community/{id}` (no slash) is a 404 on Pages; the staging Worker is more forgiving.
 * Rule order: first match wins; no rule is a prefix of another. `/api/*` and `/manager/*` are never touched.
 * Staging (Workers Static Assets) answers the same shapes in worker/src/staging-entry.ts.
 */
export const COMMUNITY_SHELL_PAGE = "/community/";
export const COMMUNITY_SHELL_FILE = "/community/index.html";
export const COMMUNITY_RULES = [
  "/community/status /community/index.html 200",
  "/community/:cid/ /community/index.html 200",
  "/community/:cid/visit/:vid/ /community/index.html 200",
];
/** Kept for callers that only need "the community rule is present". */
export const COMMUNITY_REDIRECT = COMMUNITY_RULES[1];

/** Pages that moved. Old links (texts, printed cards) keep working; query and fragment are kept. */
export const MOVED_RULES = ["/request-quote /book/ 301", "/request-quote/ /book/ 301"];

/** `_redirects` lines: moved pages, plus the community rules once the shell page exists. */
export function redirectLines(pages) {
  return [...MOVED_RULES, ...(pages.includes(COMMUNITY_SHELL_PAGE) ? COMMUNITY_RULES : [])];
}
