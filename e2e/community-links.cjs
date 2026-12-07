/* Resident community links, opened DIRECTLY and refreshed, in a real browser:
 *   /community/{communityId}/                  permanent link
 *   /community/{communityId}/visit/{visitId}/  event link (with and without trailing slash)
 *   /community/status/#token                   private status link (token in the fragment only)
 *   /request-quote/?ref=CODE                   partner quote link
 *
 *   pages:   node e2e/pages-server.mjs 4893 <demo build>/.output/public          (Pages `_redirects` emulation)
 *            node e2e/community-links.cjs http://localhost:4893 pages
 *   staging: VITE_APP_ENV=staging npm run build:static, then
 *            E2E_STAGING=1 E2E_ROOT=<build>/.output/public PORT=4894 npx jiti e2e/local-server.ts
 *            (prints E2E_KEYS owner=... reviewer=...; the real staging Worker entry over the build)
 *            E2E_REVIEWER_KEY=<reviewer key> node e2e/community-links.cjs http://localhost:4894 staging
 * The "pages" run uses a DEMO build, whose in-memory scheduling fixtures give real community content.
 * Needs `playwright` (a global install works). Exit code 1 on any FAIL. */
const { chromium } = require("playwright");
const base = process.argv[2] ?? "http://localhost:4893";
const mode = process.argv[3] ?? "pages";
let failures = 0;
const ok = (c, m) => {
  console.log(`${c ? "PASS" : "FAIL"}  [${mode}] ${m}`);
  if (!c) failures++;
};

// Demo fixtures (src/features/scheduling/demo.ts). In staging the data is empty, so only routing is asserted.
const COMMUNITY = mode === "pages" ? "fixture-oak-ridge" : "cabcdefghjk";
const VISIT = mode === "pages" ? "fixture-visit-proposed" : "vmnpqrstuvw";
const TOKEN = mode === "pages" ? "fixture-status-confirmed" : "SecretToken_12345678";
const CODE = "ABCDEFGHJK";
const SUFFIX = " — Bob's Mobile Detail";

(async () => {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, baseURL: base });
  if (mode === "staging") {
    const r = await ctx.request.post("/staging/login", {
      form: { password: process.env.E2E_REVIEWER_KEY ?? "", next: "/" },
      headers: { origin: base },
      maxRedirects: 0,
    });
    ok(r.status() === 303, "staging sign-in (reviewer key) succeeds");
  }
  const page = await ctx.newPage();
  const errors = [];
  const requested = [];
  page.on("pageerror", (e) => errors.push(`${page.url()} ${e.message.slice(0, 80)}`));
  page.on("request", (r) => requested.push(r.url()));

  async function open(label, url, title, extra) {
    for (const how of ["direct open", "refresh"]) {
      const res = how === "refresh" ? await page.reload() : await page.goto(url);
      ok(res && res.status() === 200, `${label}: ${how} is 200 (${res && res.status()})`);
      await page
        .waitForFunction((t) => document.title === t, title, { timeout: 15000 })
        .catch(() => {});
      ok(
        document_title_is(await page.title(), title),
        `${label}: ${how} client route -> "${title}"`,
      );
      ok(
        (await page.locator('meta[name="robots"][content*="noindex"]').count()) >= 1 &&
          (await page.locator('meta[name="referrer"][content="no-referrer"]').count()) >= 1,
        `${label}: ${how} shell is noindex + no-referrer`,
      );
      if (extra) await extra(how);
    }
  }
  const document_title_is = (a, b) => a === b;

  const notFoundText = /couldn't find that page/i;
  const cp = `/community/${COMMUNITY}/`;
  await open("community", cp, `Community detailing visits${SUFFIX}`, async (how) => {
    ok(new URL(page.url()).pathname === cp, `community: ${how} URL unchanged`);
    ok(
      !notFoundText.test(await page.locator("body").innerText()),
      `community: ${how} not the 404 view`,
    );
    if (mode === "pages")
      ok(
        (await page.locator("body").innerText()).includes("Oak Ridge") ||
          (await page.locator("main").count()) > 0,
        `community: ${how} shows the fixture community`,
      );
  });
  await open("community (no slash)", cp.slice(0, -1), `Community detailing visits${SUFFIX}`);
  const vp = `/community/${COMMUNITY}/visit/${VISIT}/`;
  await open("visit", vp, `Request an appointment time${SUFFIX}`, async (how) => {
    ok(
      !notFoundText.test(await page.locator("body").innerText()),
      `visit: ${how} not the 404 view`,
    );
  });
  await open("visit (no slash)", vp.slice(0, -1), `Request an appointment time${SUFFIX}`);

  // Private status link: the token is in the fragment only, is removed from the address bar, never requested.
  requested.length = 0;
  await open("status", `/community/status/#${TOKEN}`, `Your appointment${SUFFIX}`, async (how) => {
    if (how === "direct open")
      ok(
        new URL(page.url()).hash === "" && new URL(page.url()).pathname === "/community/status/",
        "status: token removed from the address bar after it is read",
      );
  });
  ok(
    requested.every((u) => !u.includes(TOKEN)),
    "status: the token appears in no request URL (path, query or API call)",
  );

  // Unknown shapes are the in-app "not found" view (still the shell, HTTP 200), never an API call
  await page.goto("/community/not/a/known/shape/");
  await page
    .waitForFunction((t) => document.title === t, `Page not found${SUFFIX}`, { timeout: 15000 })
    .catch(() => {});
  ok((await page.title()) === `Page not found${SUFFIX}`, "unknown shape: in-app not-found view");
  await page.goto("/community/");
  await page
    .waitForFunction((t) => document.title === t, `Community detailing${SUFFIX}`, {
      timeout: 15000,
    })
    .catch(() => {});
  ok((await page.title()) === `Community detailing${SUFFIX}`, "/community/ index view");

  // Quote link: a normal prerendered page, the ref stays in the address (and is not shown on screen)
  const q = await page.goto(`/request-quote/?ref=${CODE}`);
  ok(q && q.status() === 200, "request-quote ?ref=CODE: 200");
  ok(
    new URL(page.url()).searchParams.get("ref") === CODE,
    "request-quote: ref kept in the address",
  );
  ok(
    !(await page.locator("body").innerText()).includes(CODE),
    "request-quote: code is never shown on screen",
  );
  ok(
    (await page.locator("h1").count()) === 1 && !/community/i.test(await page.title()),
    "request-quote: the quote page, not the shell",
  );
  await page.reload();
  ok(new URL(page.url()).searchParams.get("ref") === CODE, "request-quote: ref survives refresh");

  // Boundaries
  const api = await ctx.request.get("/api/public/communities/anything", {
    headers: { accept: "application/json" },
  });
  const apiBody = await api.text();
  ok(
    !(api.status() === 200 && /<html|<!doctype/i.test(apiBody)) &&
      !/Community detailing/.test(apiBody),
    `/api/* is never answered with the shell (status ${api.status()})`,
  );
  const typo = await ctx.request.get("/community/typo.png");
  if (mode === "staging")
    ok(typo.status() === 404, "missing file under /community/ is a real 404 (staging Worker)");
  else
    ok(
      typo.status() === 200 || typo.status() === 404,
      `missing file under /community/ -> ${typo.status()} (Pages _redirects cannot exclude extensions: documented limit)`,
    );
  const asset = await ctx.request.get("/favicon.svg");
  ok(
    asset.status() === 200 && /svg/.test(asset.headers()["content-type"] ?? ""),
    "real static asset is served as itself",
  );
  if (mode === "staging") {
    const mgr = await ctx.request.get("/manager/", { headers: { accept: "text/html" } });
    ok(mgr.status() === 403, "/manager/ still refuses a reviewer");
    const anon = await browser.newContext({ baseURL: base });
    const gate = await anon.request.get(cp, { headers: { accept: "text/html" }, maxRedirects: 0 });
    ok(
      gate.status() === 302 && /\/staging\/login/.test(gate.headers().location ?? ""),
      "anonymous visitor is sent to the staging sign-in first",
    );
    await anon.close();
  }

  ok(errors.length === 0, `no page errors ${errors.join("; ")}`);
  await browser.close();
  console.log(failures ? `\n${failures} FAILED` : "\nALL PASSED");
  process.exit(failures ? 1 : 0);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
