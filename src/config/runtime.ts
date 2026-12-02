/**
 * Deployment settings (technical, not business content). Public values only — secrets live in the
 * Worker, never in the browser bundle. Set VITE_* at build time in the client's Cloudflare Pages project.
 */
/** Same-origin by default: the Worker is routed at <site>/api/*. */
export const API_BASE: string = (import.meta.env["VITE_API_BASE"] as string | undefined) ?? "";
/** Public Turnstile site key (safe to expose). */
export const TURNSTILE_SITE_KEY: string =
  (import.meta.env["VITE_TURNSTILE_SITE_KEY"] as string | undefined) ?? "";
/** Where "Edit My Website" sends the owner once Pages CMS is set up (e.g. https://app.pagescms.org/OWNER/REPO). */
export const CMS_URL: string = (import.meta.env["VITE_CMS_URL"] as string | undefined) ?? "";
/** Public site address for canonical/social URLs and the sitemap, e.g. https://www.example.com (no trailing slash). */
export const SITE_URL: string = (import.meta.env["VITE_SITE_URL"] as string | undefined) ?? "";
