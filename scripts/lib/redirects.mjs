/**
 * Cloudflare Pages `_redirects` rules for the static build.
 *
 * Community pages have dynamic URLs (/community/{communityId}/..., /community/status/#token) that cannot be
 * prerendered one by one. Every path under /community/ is therefore answered (status 200, a rewrite, not a
 * redirect) with the ONE prerendered shell page /community/index.html and the client router takes over.
 * Real files win over the rule in Pages (the shell itself, its assets), so this only catches unknown paths.
 * Staging (Workers Static Assets) does the same in worker/src/staging-entry.ts.
 */
export const COMMUNITY_SHELL_PAGE = "/community/";
export const COMMUNITY_REDIRECT = "/community/* /community/index.html 200";

/** `_redirects` lines for the pages the build produced (empty when the shell page does not exist yet). */
export function redirectLines(pages) {
  return pages.includes(COMMUNITY_SHELL_PAGE) ? [COMMUNITY_REDIRECT] : [];
}
