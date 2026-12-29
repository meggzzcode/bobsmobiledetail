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
import { computeGate, filterOutput, removeReviewPhotos, writeGate } from "./publish-gate.mjs";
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

// Review-only photos (src/content/review-photos.ts) never reach the live site.
if (PROD) removeReviewPhotos(OUT);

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
// /my-plan/ is opened from a customer's private link: noindex, never in the sitemap.
// /add-photos/ is opened from the QR code on the booking form: noindex, never in the sitemap.
// /my-visit/ is a customer's visit receipt: the same rule.
const isPrivateLink = (p) => p === "/my-plan/" || p === "/my-visit/" || p === "/add-photos/";
const publicPages = pages.filter(
  (p) => !p.startsWith("/manager") && !isCommunityPage(p) && !isPrivateLink(p),
);
const managerPages = pages.filter((p) => p.startsWith("/manager"));

// ---- performance: public pages start their scripts after the hero photograph has painted ----
// (scripts/lib/defer-hydration.mjs; docs/PERFORMANCE.md). The owner app keeps immediate hydration.
// DEFER_HYDRATION=0 at build time turns it off.
if (process.env.DEFER_HYDRATION !== "0") {
  let deferred = 0;
  // Interactive forms (quote, partnership inquiry, community requests) keep immediate hydration: a tap that lands before the
  // scripts start is lost, and a customer who is filling a form matters more than the paint of a page
  // that has no hero photograph (e2e/quote-server-errors.cjs caught this on the merged build).
  const interactive = (x) =>
    x.startsWith("/book") ||
    x.startsWith("/returning-customer") ||
    x.startsWith("/my-plan") ||
    x.startsWith("/my-visit") ||
    x.startsWith("/add-photos") ||
    x.startsWith("/partnerships") ||
    isCommunityPage(x);
  for (const p of pages.filter((x) => !x.startsWith("/manager") && !interactive(x))) {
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
// Same approved tokens as the site (charcoal #172125, bright teal accent, Barlow Condensed + Inter from
// this build's own font files), the logo when it ships in this build, and the demo/staging notice only
// on non-production builds. Pages serves it with a real 404 status.
{
  const assetsDir = join(OUT, "assets");
  const font = (re) =>
    existsSync(assetsDir) ? readdirSync(assetsDir).find((f) => re.test(f)) : undefined;
  const barlow = font(/^barlow-condensed-latin-700-normal-.*\.woff2$/);
  const inter = font(/^inter-latin-400-normal-.*\.woff2$/);
  const faces = [
    barlow &&
      `@font-face{font-family:"Barlow Condensed";font-weight:700;font-display:swap;src:url(/assets/${barlow}) format("woff2")}`,
    inter &&
      `@font-face{font-family:Inter;font-weight:400;font-display:swap;src:url(/assets/${inter}) format("woff2")}`,
  ]
    .filter(Boolean)
    .join("");
  const logo = existsSync(join(OUT, "uploads/bobs-mobile-detail-logo.webp"))
    ? `<a class="logo" href="/"><img src="/uploads/bobs-mobile-detail-logo.webp" width="195" height="100" alt="Bob's Mobile Detail Service - home"></a>`
    : `<a class="logo word" href="/">Bob's Mobile Detail</a>`;
  const notice = PREVIEW
    ? `<p class="notice">${
        ENV === "staging"
          ? "Private staging site — restricted testers only. Use fictional details; nothing here is a real customer request."
          : "Private website demonstration — illustrative content and functionality."
      }</p>`
    : "";
  writeFileSync(
    join(OUT, "404.html"),
    `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex"><meta name="theme-color" content="#172125"><title>Page not found</title>
<style>${faces}
*{box-sizing:border-box}body{margin:0;min-height:100dvh;display:flex;flex-direction:column;background:#172125;color:#fff;font-family:Inter,system-ui,sans-serif;line-height:1.5}
.notice{margin:0;background:#690d58;padding:6px 16px;text-align:center;font-size:.75rem;font-weight:600;color:#fff}
main{flex:1;display:grid;place-items:center;padding:32px 20px;text-align:center}
.logo{display:inline-block;margin-bottom:28px;color:#fff;text-decoration:none}.logo img{display:block;height:auto;width:min(195px,60vw)}.word{font-family:"Barlow Condensed","Arial Narrow",sans-serif;font-size:2rem;font-weight:700}
.eyebrow{margin:0;color:#16cbcd;letter-spacing:.15em;text-transform:uppercase;font-size:.8rem;font-weight:600}
h1{font-family:"Barlow Condensed","Arial Narrow",Arial,sans-serif;font-weight:700;font-size:clamp(2.4rem,9vw,4rem);line-height:1.02;margin:.25em 0 .3em}
p{color:#bcc5c2;margin:0}.actions{display:flex;flex-wrap:wrap;gap:12px;justify-content:center;margin-top:28px}
a.btn{display:inline-flex;align-items:center;justify-content:center;min-height:48px;padding:0 24px;border-radius:6px;font-weight:700;text-decoration:none}
a.primary{background:#16cbcd;color:#172125}a.second{border:1px solid #bcc5c2;color:#fff}
a:focus-visible{outline:3px solid #16cbcd;outline-offset:3px}@media (max-width:420px){a.btn{width:100%}}</style></head>
<body>${notice ? `<aside aria-label="Site notice">${notice}</aside>` : ""}<main><div>${logo}<p class="eyebrow">Page not found</p>
<h1>Looks like we missed a spot.</h1><p>The page you're looking for isn't here.</p>
<div class="actions"><a class="btn primary" href="/">Return home</a><a class="btn second" href="/book/">Book your detail</a></div></div></main></body></html>\n`,
  );
}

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
  "  Referrer-Policy: no-referrer", // private status links: header-level, in addition to the page meta
  "",
];
if (PREVIEW) headers.splice(2, 0, "  X-Robots-Tag: noindex, nofollow");
appendFileSync(join(OUT, "_headers"), headers.join("\n"));

// ---- _redirects: dynamic community URLs are served by the one prerendered shell page ----
const redirects = redirectLines(pages);
writeFileSync(join(OUT, "_redirects"), redirects.join("\n") + "\n");
if (!pages.includes(COMMUNITY_SHELL_PAGE) && PROD)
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

// Cloudflare's always-pass Turnstile test keys must never reach a real address (.test hosts are local checks).
if (PROD && !/\.test$/.test(SITE))
  for (const f of walk(OUT))
    if (/\.(html|js)$/.test(f) && /[123]x0{20}[A-F]{2}/.test(readFileSync(f, "utf8")))
      fail(`${relative(OUT, f)} carries a Turnstile test key`);

if (PROD)
  for (const f of walk(OUT))
    if (/\.(html|js|css|json|xml)$/.test(f) && /review-photos\/[a-z]/.test(readFileSync(f, "utf8")))
      fail(`${relative(OUT, f)} refers to a review-only photo`);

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
  "/areas/",
  "/partnerships/",
  "/book/",
  "/questions/",
  "/privacy/",
  "/manager/",
  "/manager/inquiries/",
  "/manager/website/",
  "/manager/more/",
  "/manager/help/",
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
  const isCommunity = isCommunityPage(p) || isPrivateLink(p); // private-link pages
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
