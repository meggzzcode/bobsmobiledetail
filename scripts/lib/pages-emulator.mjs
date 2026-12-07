/**
 * Cloudflare Pages static-hosting emulation, used only by tests and e2e (never shipped).
 *
 * It models the parts of Pages that the site depends on, in this order:
 *   1. an exact file wins (`/a/b.js`, `/a/index.html` via `/a/index.html`);
 *   2. a directory with an index.html answers `/a/` (200) and redirects `/a` to `/a/` (308, query kept);
 *   3. `_redirects` rules, in file order: `from to 200` is a REWRITE (the page is served at the original
 *      URL), any 3xx is a redirect; `*` is a greedy splat. Pages only applies a 200 rule when no real asset
 *      matched, so the rule never shadows the shell or its assets;
 *   4. otherwise `/404.html` with status 404.
 *
 * Known difference from the Worker staging entry: a `_redirects` rule cannot exclude file extensions, so
 * a MISSING path such as `/community/typo.png` is answered with the shell (200) on Pages, while the staging
 * Worker (worker/src/staging-entry.ts isCommunityShellPath) answers 404. Real assets never live under /community/.
 */

/** @param {string} text */
export function parseRedirects(text) {
  const rules = [];
  for (const raw of text.split("\n")) {
    const line = raw.trim();
    if (!line || line.startsWith("#")) continue;
    const [from, to, status] = line.split(/\s+/);
    if (!from || !to) continue;
    rules.push({ from, to, status: Number(status ?? 301) });
  }
  return rules;
}

const escapeRe = (s) => s.replace(/[.+?^${}()|[\]\\]/g, "\\$&");
function matchRule(rule, pathname) {
  const re = new RegExp("^" + rule.from.split("*").map(escapeRe).join("(.*)") + "$");
  const m = re.exec(pathname);
  if (!m) return null;
  let to = rule.to;
  if (m[1] !== undefined) to = to.replace(":splat", m[1]);
  return to;
}

/**
 * @param {string} pathname  request path (no query)
 * @param {{ hasFile: (p: string) => boolean, redirects?: string }} site  `hasFile("/x/index.html")`
 * @returns {{ status: number, file?: string, location?: string }}
 */
export function resolvePagesRequest(pathname, site) {
  const rules = parseRedirects(site.redirects ?? "");
  const p = pathname;
  if (!p.endsWith("/") && site.hasFile(p)) return { status: 200, file: p };
  if (p.endsWith("/") && site.hasFile(p + "index.html"))
    return { status: 200, file: p + "index.html" };
  if (!p.endsWith("/") && site.hasFile(p + "/index.html"))
    return { status: 308, location: p + "/" };
  for (const r of rules) {
    const to = matchRule(r, p);
    if (to === null) continue;
    if (r.status === 200) {
      if (site.hasFile(to)) return { status: 200, file: to };
      continue;
    }
    return { status: r.status, location: to };
  }
  return { status: 404, file: "/404.html" };
}
