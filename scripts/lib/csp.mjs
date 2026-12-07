/**
 * Content-Security-Policy for the static site (written into `_headers` by scripts/finalize-static.mjs; Cloudflare
 * Pages and Workers Static Assets both read that file). One builder so the tests and the build agree.
 *
 * Why each source is there:
 *  - script-src 'unsafe-inline': the prerendered pages carry inline hydration/bootstrap scripts whose content
 *    changes every build, so a hash/nonce list is not possible with a static host.
 *  - https://challenges.cloudflare.com in script-src / frame-src / connect-src: the Turnstile widget (script,
 *    challenge iframe, and its verification requests). Without all three the quote form cannot be submitted.
 *  - connect-src 'self' + the Worker origin (VITE_API_BASE): inquiry, owner API and scheduling calls. Owner
 *    sign-in (Cloudflare Access / staging session cookie) is same-site navigation and needs no extra source.
 *  - img-src data: blob:, style-src 'unsafe-inline' (React style attributes), font-src 'self' data:,
 *    worker-src/manifest-src 'self' (the Manager service worker and web manifest).
 *  - frame-ancestors 'none' (no framing), object-src 'none', base-uri/form-action 'self'.
 */
export const TURNSTILE_ORIGIN = "https://challenges.cloudflare.com";

/** The origin of the Worker API, or "" when the API is same-origin / unset / not a valid http(s) URL. */
export function apiOrigin(apiBase) {
  try {
    const u = new URL(String(apiBase ?? ""));
    return u.protocol === "https:" || u.protocol === "http:" ? u.origin : "";
  } catch {
    return "";
  }
}

export function buildCsp({ apiBase = "" } = {}) {
  const api = apiOrigin(apiBase);
  const directives = {
    "default-src": ["'self'"],
    "script-src": ["'self'", "'unsafe-inline'", TURNSTILE_ORIGIN],
    "style-src": ["'self'", "'unsafe-inline'"],
    "img-src": ["'self'", "data:", "blob:"],
    "font-src": ["'self'", "data:"],
    "media-src": ["'self'", "blob:"],
    "connect-src": ["'self'", ...(api ? [api] : []), TURNSTILE_ORIGIN],
    "frame-src": [TURNSTILE_ORIGIN],
    "worker-src": ["'self'"],
    "manifest-src": ["'self'"],
    "object-src": ["'none'"],
    "base-uri": ["'self'"],
    "form-action": ["'self'"],
    "frame-ancestors": ["'none'"],
  };
  return Object.entries(directives)
    .map(([k, v]) => `${k} ${v.join(" ")}`)
    .join("; ");
}
