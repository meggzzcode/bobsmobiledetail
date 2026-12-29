/**
 * STAGING entry point: ONE Worker serves the static site (Workers Static Assets, run_worker_first),
 * the Business Manager and the inquiry API on one workers.dev origin, behind a staging sign-in.
 * Production keeps using worker/src/index.ts directly (Cloudflare Access). See docs/STAGING.md.
 */
import { parseCommunityPath } from "../../src/shared/community-paths";
import { buildCsp } from "../../scripts/lib/csp.mjs";
import { handle, type Deps } from "./index";
import { intakeFetch, isIntakePath, isReviewPath, reviewFetch } from "./intake";
import { purgeExpired } from "./inquiries";
import {
  clearCookie,
  createSession,
  destroySession,
  getSession,
  loginThrottled,
  purgeSessions,
  recordLoginFailure,
  roleForKey,
  sessionCookie,
  type Role,
} from "./staging-auth";
import type { Env } from "./types";
import { LOGIN_LOGO } from "./brand.generated";

const SEC: Record<string, string> = {
  "cache-control": "private, no-store",
  "x-content-type-options": "nosniff",
  "x-frame-options": "DENY",
  "referrer-policy": "same-origin",
  "x-robots-tag": "noindex, nofollow",
};
const text = (s: number, body: string, extra: Record<string, string> = {}) =>
  new Response(body, {
    status: s,
    headers: { ...SEC, "content-type": "text/plain; charset=utf-8", ...extra },
  });

/**
 * Where to go after sign-in: a same-origin RELATIVE path (+ optional query) only. Rejects anything that is not
 * `/something` (no `//host`, no `https:`, no backslash, no control characters), the sign-in routes themselves,
 * and anything over 512 characters. It never contains a fragment: see LOGIN_SCRIPT.
 */
export const safeNext = (n: string | null) =>
  n && n.length <= 512 && /^\/(?!\/|staging)[\w\-./?=&%]*$/.test(n) && !n.includes("\\") ? n : "/";

/**
 * PRIVATE STATUS LINKS (/community/status/#token) SURVIVE THE SIGN-IN BOUNCE WITHOUT THE SERVER EVER SEEING THE
 * TOKEN. Browsers never send a fragment, so the 302 to /staging/login carries only the path (and query); but a
 * browser carries the original fragment onto a redirect target that has none of its own (Fetch standard), so the
 * sign-in page URL still ends in `#token`. This one-line script copies a well-formed fragment onto the form's
 * `action`; the 303 after a successful sign-in has no fragment of its own, so it inherits that one and the
 * browser lands on `next#token`. The fragment is never put in a form field, query, cookie, storage, log line,
 * Referer (fragments are never sent) or external link. The page is `no-store` and its CSP allows exactly this
 * script by hash (LOGIN_SCRIPT_HASH; a test pins the pair).
 */
export const LOGIN_SCRIPT =
  '(function(){var h=location.hash,f=document.forms[0];if(f&&/^#[A-Za-z0-9_-]{1,200}$/.test(h))f.setAttribute("action",f.getAttribute("action")+h)})();';
export const LOGIN_SCRIPT_HASH = "sha256-xhYsHk0pQGQyC+AdI8Z1DF1Lm2T4RqLA3lSssoialJk=";

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/** Sign-in HTML. `logo` is a same-origin path baked in at build time (null = text wordmark only). */
export function loginHtml(msg = "", next = "/", logo: string | null = LOGIN_LOGO): string {
  const mark = logo
    ? `<img class="logo" src="${esc(logo)}" alt="Bob's Mobile Detail logo" width="195" height="100">`
    : "";
  const css =
    "*{box-sizing:border-box}body{margin:0;min-height:100dvh;display:grid;place-items:center;background:#172125;color:#f6f3ec;font:17px/1.5 Inter,system-ui,-apple-system,'Segoe UI',Roboto,sans-serif;padding:24px}" +
    "main{width:min(100%,380px)}.wm{display:block;line-height:1;margin:0 0 20px}.wm b{display:block;font:700 2.4rem/1 'Barlow Condensed','Arial Narrow',system-ui,sans-serif;letter-spacing:.01em}" +
    ".wm i{display:block;width:28px;height:2px;margin:6px 0;background:#e850ca}.wm small{font-size:.65rem;font-weight:600;letter-spacing:.24em;text-transform:uppercase;color:#16cbcd}" +
    "h1{font:700 1.9rem/1.1 'Barlow Condensed','Arial Narrow',system-ui,sans-serif;margin:0 0 8px}p{color:#bcc5c2;font-size:.95rem;margin:0 0 4px}label{display:block;margin-top:20px;font-weight:600}" +
    "input,button{width:100%;min-height:48px;font:inherit;border-radius:6px;padding:0 12px;margin-top:8px}input{background:#fff;color:#172125;border:1px solid #8a928e}" +
    "input:focus-visible,button:focus-visible{outline:2px solid #16cbcd;outline-offset:2px}button{margin-top:16px;background:#16cbcd;color:#172125;font-weight:700;border:0;cursor:pointer}button:hover{background:#4fdada}" +
    ".e{margin-top:16px;padding:10px 12px;border:1px solid #ff9f9f;border-left-width:4px;border-radius:6px;color:#ffd4d4;font-weight:600}.logo{display:block;width:auto;height:72px;max-width:100%;margin:0 0 16px}";
  const wordmark = logo
    ? ""
    : `<span class="wm" aria-hidden="true"><b>Bob’s</b><i></i><small>Mobile Detail</small></span>`;
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow"><meta name="theme-color" content="#172125"><title>Staging sign-in</title><style>${css}</style></head><body><main>${mark}${wordmark}<h1>Bob's Mobile Detail — staging</h1><p>Restricted testers only. Use fictional details.</p><form method="post" action="/staging/login"><label for="k">Access key</label><input id="k" name="password" type="password" autocomplete="current-password" required maxlength="256"><input type="hidden" name="next" value="${esc(next)}">${msg ? `<p class="e" role="alert">${esc(msg)}</p>` : ""}<button type="submit">Sign in</button></form></main><script>${LOGIN_SCRIPT}</script></body></html>`;
}

function loginPage(msg = "", next = "/", status = 200, extra: Record<string, string> = {}) {
  const html = loginHtml(msg, next);
  return new Response(html, {
    status,
    headers: {
      ...SEC,
      "content-type": "text/html; charset=utf-8",
      "content-security-policy": `default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; script-src '${LOGIN_SCRIPT_HASH}'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'`,
      ...extra,
    },
  });
}

const PUBLIC_ASSET = [/^\/manager\/manifest\.webmanifest$/, /^\/manager\/icons\/[\w.-]+$/]; // needed to install the app; no private content
const needsOwner = (p: string) => {
  // The static-assets layer may decode percent-escapes, and an owner path must not become reachable by spelling
  // it differently: judge the raw path AND the decoded, lower-cased one. An undecodable path is owner-only.
  let decoded: string;
  try {
    decoded = decodeURIComponent(p).toLowerCase();
  } catch {
    return true;
  }
  return [p, decoded].some((x) => x === "/manager" || x.startsWith("/manager/"));
};

export async function stagingFetch(req: Request, env: Env, deps: Deps = {}): Promise<Response> {
  const url = new URL(req.url);
  // Fail closed unless fully configured, and only ever answer on the one expected hostname.
  if (env.AUTH_MODE !== "session" || !env.ALLOWED_ORIGIN || !env.SESSION_SECRET || !env.ASSETS)
    return text(503, "Staging is not configured.");
  if (url.host !== new URL(env.ALLOWED_ORIGIN).host) return text(404, "Not found.");
  const path = url.pathname;
  const ip = req.headers.get("cf-connecting-ip");
  const sameOrigin = req.headers.get("origin") === env.ALLOWED_ORIGIN;

  // The one page outside the sign-in: the owner's intake form, with its own link token (worker/src/intake.ts).
  if (isIntakePath(path)) return intakeFetch(req, env);

  if (path === "/staging/login") {
    if (req.method === "GET") return loginPage("", safeNext(url.searchParams.get("next")));
    if (req.method !== "POST") return text(405, "Method not allowed.");
    if (!sameOrigin) return text(403, "Request not allowed.");
    const raw = await req.text();
    if (raw.length > 2048) return text(413, "Too large.");
    const form = new URLSearchParams(raw);
    const next = safeNext(form.get("next"));
    const now = Math.floor(Date.now() / 1000);
    if (await loginThrottled(env, ip, now))
      return loginPage("Too many attempts. Try again in 15 minutes.", next, 429, {
        "retry-after": "900",
      });
    const hit = await roleForKey(form.get("password") ?? "", env);
    if (!hit) {
      await recordLoginFailure(env, ip, now);
      return loginPage("That key is not valid.", next, 401);
    }
    const s = await createSession(env, hit.role, hit.tag, now);
    const dest = hit.role === "reviewer" && needsOwner(next) ? "/" : next; // never bounce a reviewer into /manager
    return new Response(null, {
      status: 303,
      headers: { ...SEC, location: dest, "set-cookie": sessionCookie(s.token, s.maxAge) },
    });
  }

  if (path === "/staging/logout") {
    if (req.method !== "POST") return text(405, "Method not allowed.");
    if (!sameOrigin) return text(403, "Request not allowed.");
    await destroySession(req, env);
    const h = { ...SEC, "set-cookie": clearCookie() };
    return req.headers.get("x-requested-with") === "manager"
      ? new Response(null, { status: 204, headers: h })
      : new Response(null, { status: 303, headers: { ...h, location: "/staging/login" } });
  }

  if ((req.method === "GET" || req.method === "HEAD") && PUBLIC_ASSET.some((r) => r.test(path))) {
    const r = await env.ASSETS.fetch(req);
    return withHeaders(r);
  }

  const role: Role | null = await getSession(req, env);
  const wantsHtml = req.method === "GET" && (req.headers.get("accept") ?? "").includes("text/html");
  if (!role) {
    if (wantsHtml && !path.startsWith("/api/"))
      return new Response(null, {
        status: 302,
        headers: {
          ...SEC,
          location: `/staging/login?next=${encodeURIComponent(path + url.search)}`,
        },
      });
    return text(401, "Sign in required.");
  }
  if (path.startsWith("/api/")) return withHeaders(await handle(req, env, deps));
  if (needsOwner(path) && role !== "owner") return text(403, "Owner access required.");
  if (isReviewPath(path))
    return role === "owner" ? reviewFetch(req, env) : text(403, "Owner access required.");
  if (req.method !== "GET" && req.method !== "HEAD") return text(405, "Method not allowed.");
  // The booking page moved (same rule as the Pages `_redirects`).
  if (path === "/request-quote" || path === "/request-quote/")
    return withHeaders(
      new Response(null, { status: 301, headers: { location: `/book/${url.search}` } }),
    );
  if (isCommunityShellPath(path))
    return withHeaders(await serveCommunityShell(req, env.ASSETS, url));
  return withHeaders(await env.ASSETS.fetch(req));
}

/**
 * Dynamic public pages (/community/{communityId}/..., /community/status/#token) cannot be prerendered one
 * by one, so the known resident link shapes under /community/ are served by the ONE prerendered shell page
 * (/community/index.html) and the client router takes over. This runs only AFTER the staging session gate
 * above, so the shell is as private as every other staging page; only the known resident link shapes get the
 * shell, and every other path (file extensions, unknown shapes, anything outside /community/) keeps the normal
 * asset lookup and its 404.
 */
export function isCommunityShellPath(path: string): boolean {
  if (path !== "/community" && !path.startsWith("/community/")) return false;
  // The SAME shapes the Pages `_redirects` rules answer (scripts/lib/redirects.mjs): the index, a community, a
  // visit, the status page. Anything else under /community/ (a missing image, a typo, an unknown deep path) keeps
  // the normal asset lookup and its real 404; it is never answered with the HTML shell.
  return parseCommunityPath(path).kind !== "not-found";
}

async function serveCommunityShell(
  req: Request,
  assets: NonNullable<Env["ASSETS"]>,
  url: URL,
): Promise<Response> {
  // The exact prerendered page first (served at the directory URL); fall back to the file name.
  for (const p of ["/community/", "/community/index.html"]) {
    const r = await assets.fetch(
      new Request(new URL(p, url), { method: req.method, headers: req.headers }),
    );
    if (r.status === 200) return r;
  }
  return assets.fetch(req); // no shell in this build: behave exactly like before (the asset 404)
}

/**
 * The site CSP is written into `_headers` at build time, but whether Workers Static Assets applies `_headers` to
 * responses fetched through the ASSETS binding while this Worker runs first is not something the repository can
 * prove. So the Worker itself guarantees it: every HTML response leaves with the CSP, whatever the assets layer did.
 * (Staging is same-origin, so no extra connect-src origin is needed.)
 */
const SITE_CSP = buildCsp({ apiBase: "" });

function withHeaders(r: Response): Response {
  const h = new Headers(r.headers);
  for (const [k, v] of Object.entries(SEC)) h.set(k, v);
  if ((h.get("content-type") ?? "").includes("text/html"))
    h.set("content-security-policy", SITE_CSP);
  h.delete("etag");
  h.delete("last-modified");
  return new Response(r.body, { status: r.status, statusText: r.statusText, headers: h });
}

export default {
  fetch: (req: Request, env: Env, ctx: { waitUntil(p: Promise<unknown>): void }) =>
    stagingFetch(req, env, { waitUntil: (p) => ctx.waitUntil(p) }),
  async scheduled(_e: unknown, env: Env, ctx: { waitUntil(p: Promise<unknown>): void }) {
    ctx.waitUntil(Promise.all([purgeExpired(env), purgeSessions(env)]));
  },
};
