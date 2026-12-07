#!/usr/bin/env node
/**
 * Post-build step for Cloudflare Pages: writes 404.html, _headers, robots.txt and
 * sitemap.xml into the static output, then verifies the result. Fails the build (exit 1) on any
 * problem so a broken or unsafe deployment is never published.
 *
 *   npm run build:static          (demo build: noindex everywhere, sample data allowed)
 *   VITE_DEMO_MODE=false VITE_SITE_URL=https://example.com npm run build:static   (production build)
 */
import {
  existsSync,
  readFileSync,
  readdirSync,
  statSync,
  writeFileSync,
  appendFileSync,
} from "node:fs";
import { join, relative } from "node:path";

import { checkContent } from "./check-content.mjs";
import { resolveAppEnv } from "./app-env.mjs";
import { COMMUNITY_SHELL_PAGE, redirectLines } from "./lib/redirects.mjs";
import { buildCsp } from "./lib/csp.mjs";
import { deferHydration } from "./lib/defer-hydration.mjs";
import { computeGate, filterOutput, writeGate } from "./publish-gate.mjs";
import { scanMedia } from "./scan-public-output.mjs";

const OUT = ".output/public";
const ENV = resolveAppEnv(process.env.VITE_APP_ENV, process.env.VITE_DEMO_MODE);
const DEMO = ENV === "demo"; // simulated
const PROD = ENV === "production"; // public launch build
const PREVIEW = !PROD; // demo or staging: noindex, no sitemap
const SITE = (process.env.VITE_SITE_URL ?? "").replace(/\/$/, "");
const errors = [];
const fail = (m) => errors.push(m);

if (!existsSync(OUT)) {
  console.error(`[finalize] ${OUT} not found — run the build first.`);
  process.exit(1);
}

// ---- publish gate: ship only processed media (docs/MEDIA-PIPELINE.md) ----
// Re-evaluated here (not trusted from the start of the build) so the output is always filtered against the
// current files. Withheld media is listed, never a failure; only an internal error or a leak that survives the
// filter (a bug in the filter) fails the build.
{
  const gate = computeGate();
  writeGate(gate);
  const res = filterOutput({ outDir: OUT, gate });
  for (const r of res.removed)
    console.log(`[finalize] withheld from output: ${r.path} (${r.reason})`);
  for (const p of gate.pending) console.log(`[finalize] not published yet (unprocessed): ${p}`);
  for (const r of gate.rejected) console.log(`[finalize] not published (rejected): ${r.path}`);
  for (const f of scanMedia({ dir: OUT })) fail(`media leak after filtering: ${f.file}: ${f.rule}`);
}

function* walk(dir) {
  for (const e of readdirSync(dir)) {
    const p = join(dir, e);
    if (statSync(p).isDirectory()) yield* walk(p);
    else yield p;
  }
}
const pages = [...walk(OUT)]
  .filter((f) => f.endsWith("index.html"))
  .map((f) => "/" + relative(OUT, f).replace(/index\.html$/, ""));
// /community/ is the shell for private per-community links: noindex, never in the sitemap.
const isCommunityPage = (p) => p.startsWith("/community");
const publicPages = pages.filter((p) => !p.startsWith("/manager") && !isCommunityPage(p));
const managerPages = pages.filter((p) => p.startsWith("/manager"));

// ---- performance: public pages start their scripts after the hero photograph has painted ----
// (scripts/lib/defer-hydration.mjs; docs/PERFORMANCE.md). The owner app keeps immediate hydration.
// DEFER_HYDRATION=0 at build time turns it off.
if (process.env.DEFER_HYDRATION !== "0") {
  let deferred = 0;
  for (const p of pages.filter((x) => !x.startsWith("/manager"))) {
    const file = join(OUT, p, "index.html");
    const before = readFileSync(file, "utf8");
    const after = deferHydration(before);
    if (after !== before) {
      writeFileSync(file, after);
      deferred += 1;
    }
  }
  console.log(`[finalize] deferred hydration on ${deferred} public pages`);
}

// ---- 404 page (static, brand-styled, works without JavaScript) ----
writeFileSync(
  join(OUT, "404.html"),
  `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex"><title>Page not found</title>
<style>body{margin:0;min-height:100dvh;display:grid;place-items:center;background:#0B0F14;color:#fff;font-family:Inter,system-ui,sans-serif;padding:24px;text-align:center}
h1{font-size:clamp(2rem,6vw,3.25rem);margin:.2em 0}p{color:#c9d1d9}a{display:inline-block;margin:.5rem;padding:14px 22px;border-radius:6px;background:#16CBCD;color:#0B0F14;font-weight:700;text-decoration:none}</style></head>
<body><main><p style="color:#16CBCD;letter-spacing:.15em;text-transform:uppercase;font-size:.8rem">Page not found</p>
<h1>Looks like we missed a spot.</h1><p>The page you're looking for isn't here.</p>
<a href="/">Return home</a><a href="/request-quote/">Get a quote</a></main></body></html>\n`,
);

// ---- headers ----
const common = [
  "  X-Content-Type-Options: nosniff",
  "  Referrer-Policy: strict-origin-when-cross-origin",
  "  Permissions-Policy: camera=(), microphone=(), geolocation=(), payment=()",
  "  X-Frame-Options: DENY",
  // Allows Turnstile (challenges.cloudflare.com script/frame/connect) and the Worker API; see scripts/lib/csp.mjs.
  `  Content-Security-Policy: ${buildCsp({ apiBase: process.env.VITE_API_BASE ?? "" })}`,
];
const headers = [
  "",
  "/*",
  ...common,
  "",
  "/manager/*",
  "  Cache-Control: no-store",
  "  X-Robots-Tag: noindex, nofollow",
  "",
  "/manager/sw.js",
  "  Cache-Control: no-cache",
  "  Service-Worker-Allowed: /manager/",
  "",
  "/manager/manifest.webmanifest",
  "  Content-Type: application/manifest+json",
  "",
  "/community/*",
  "  X-Robots-Tag: noindex, nofollow",
  "",
];
if (PREVIEW) headers.splice(2, 0, "  X-Robots-Tag: noindex, nofollow");
appendFileSync(join(OUT, "_headers"), headers.join("\n"));

// ---- _redirects: dynamic community URLs are served by the one prerendered shell page ----
const redirects = redirectLines(pages);
if (redirects.length) writeFileSync(join(OUT, "_redirects"), redirects.join("\n") + "\n");
else if (PROD)
  console.warn(
    `[finalize] warning: no prerendered ${COMMUNITY_SHELL_PAGE} shell page, so /community/* links will 404 (add it to vite.config.ts pages).`,
  );

// ---- robots + sitemap ----
if (PREVIEW) {
  writeFileSync(join(OUT, "robots.txt"), "User-agent: *\nDisallow: /\n");
} else {
  if (!SITE) fail("VITE_SITE_URL is required for a production build (canonical URLs, sitemap).");
  writeFileSync(
    join(OUT, "robots.txt"),
    `User-agent: *\nAllow: /\nDisallow: /manager/\nDisallow: /api/\n${SITE ? `Sitemap: ${SITE}/sitemap.xml\n` : ""}`,
  );
  const urls = publicPages
    .filter((p) => p !== "/privacy/" || true)
    .map((p) => `  <url><loc>${SITE}${p}</loc></url>`)
    .join("\n");
  writeFileSync(
    join(OUT, "sitemap.xml"),
    `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`,
  );
}

// ---- content + approval gates ----
const content = checkContent();
for (const w of content.warnings) console.warn(`[finalize] warning: ${w}`);
for (const e of content.errors) fail(e);

// ---- verification ----
const required = [
  "/",
  "/services/",
  "/our-work/",
  "/about/",
  "/partnerships/",
  "/request-quote/",
  "/privacy/",
  "/manager/",
  "/manager/inquiries/",
  "/manager/website/",
  "/manager/more/",
  "/manager/growth/",
  "/manager/partner/",
  "/manager/visit/",
  "/manager/visit-new/",
];
for (const r of required) if (!pages.includes(r)) fail(`missing prerendered page ${r}`);
for (const f of [
  "manager/sw.js",
  "manager/manifest.webmanifest",
  "manager/offline.html",
  "manager/icons/icon-192.png",
  "manager/icons/icon-512.png",
  "manager/icons/maskable-512.png",
  "404.html",
  "_headers",
])
  if (!existsSync(join(OUT, f))) fail(`missing ${f}`);

const noindex = /<meta[^>]+name="robots"[^>]+noindex/i;
for (const p of pages) {
  const html = readFileSync(join(OUT, p, "index.html"), "utf8");
  const isManager = p.startsWith("/manager");
  const isCommunity = isCommunityPage(p);
  if ((PREVIEW || isManager || isCommunity) && !noindex.test(html)) fail(`${p} must be noindex`);
  if (PROD && !isManager && !isCommunity && noindex.test(html))
    fail(`${p} is noindex in a production build`);
  if (!DEMO && /Sample Oaks|\(sample\)|jordan\.sample|demo\.customer@example/.test(html))
    fail(`${p} contains demo sample data in a production build`);
  if (!DEMO && isManager && /demonstration|not protected/i.test(html))
    fail(`${p} still shows demo wording in production`);
  if (PROD && !isManager && !isCommunity && !html.includes(`<link rel="canonical" href="${SITE}`))
    fail(`${p} lacks an absolute canonical URL`);
  if (PROD) {
    const uploads = [...html.matchAll(/(?:src|href)="(\/uploads\/[^"]+)"/g)].map((m) => m[1]);
    if (/permission pending/.test(html)) fail(`${p} carries a demo-only permission label`);
    for (const u of uploads)
      if (!content.approved.includes(u)) fail(`${p} publishes unapproved owner photo ${u}`);
    if (
      !content.pricesConfirmed &&
      /Starting at \$|Fixed price|\$\d/.test(html.replace(/<script[\s\S]*?<\/script>/g, ""))
    )
      fail(`${p} shows a price while prices are unconfirmed`);
  }
  if (!/<title>[^<]{8,}<\/title>/.test(html)) fail(`${p} has no meaningful <title>`);
  if (!isManager && (html.match(/<h1[ >]/g) ?? []).length !== 1)
    fail(`${p} must have exactly one <h1>`);
}
const titles = publicPages.map(
  (p) => readFileSync(join(OUT, p, "index.html"), "utf8").match(/<title>([^<]*)<\/title>/)?.[1],
);
if (!DEMO && !existsSync(join(OUT, "manager/inquiry/index.html")))
  fail("missing live inquiry page /manager/inquiry/");
if (DEMO && existsSync(join(OUT, "manager/inquiry/index.html")))
  fail("demo build must not contain the live inquiry page");
if (new Set(titles).size !== titles.length) fail("public pages share a duplicate <title>");

if (errors.length) {
  console.error(`[finalize] FAILED (${ENV} build):\n - ${errors.join("\n - ")}`);
  process.exit(1);
}
console.log(`[finalize] OK (${ENV} build): ${pages.length} pages, ${publicPages.length} public.`);
