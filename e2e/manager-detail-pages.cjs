/* Direct-open + refresh of the owner detail pages that live on ONE static page each:
 *   /manager/partner/?id=…   /manager/visit/?id=…   /manager/visit-new/?partnerId=…
 * Static hosting cannot prerender dynamic ids, so these must load straight from the address bar, survive a
 * refresh, and leave the service worker / offline behaviour alone.
 *
 *   node e2e/manager-detail-pages.cjs <baseUrl> demo|live
 *   demo: any static server of a demo build (e.g. `node e2e/pages-server.mjs 4891 <dir>`); uses the demo fixtures.
 *   live: `E2E_ROOT=<live build> PORT=4892 npx jiti e2e/local-server.ts` (real Worker code, in-memory D1).
 * Needs `playwright` (global install is fine). Exit code 1 on any FAIL. */
const { chromium } = require("playwright");
const base = process.argv[2] ?? "http://localhost:4891";
const mode = process.argv[3] ?? "demo";
let failures = 0;
const ok = (c, m) => {
  console.log(`${c ? "PASS" : "FAIL"}  [${mode}] ${m}`);
  if (!c) failures++;
};

(async () => {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, baseURL: base });
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(`${page.url()} ${e.message.slice(0, 80)}`));

  let partnerId = "p-207";
  let visitId = "visit-fixture-proposed";
  let partnerName = /./;
  if (mode === "live") {
    await page.goto("/manager/inquiries/new/?kind=partnership");
    await page.waitForLoadState("networkidle"); // let the form hydrate: text typed earlier is reset by hydration
    await page.fill("#add-org", "Birch Hollow Apartments");
    await page.fill("#add-name", "Dana Manager");
    await page.fill("#add-phone", "(404) 555-0188");
    await page.getByRole("button", { name: "Save partnership" }).click();
    await page.waitForURL(/\/manager\/inquiry\/?\?id=PM-[A-Z0-9]{8}/);
    partnerId = new URL(page.url()).searchParams.get("id");
    visitId = "V-NOSUCH01"; // no visit exists: the static page must still load and say so
    partnerName = /Birch Hollow Apartments/;
  }

  async function check(label, url, probe) {
    // 1. direct open (cold address-bar navigation)
    const res = await page.goto(url);
    ok(res && res.status() === 200, `${label}: direct open is 200 (${res && res.status()})`);
    ok(
      (await page.locator('meta[name="robots"][content*="noindex"]').count()) === 1,
      `${label}: noindex`,
    );
    ok(
      /no-store/.test((await res.headerValue("cache-control")) ?? ""),
      `${label}: Cache-Control no-store`,
    );
    await probe();
    // 2. refresh
    const again = await page.reload();
    ok(again && again.status() === 200, `${label}: refresh is 200`);
    await probe();
    ok(
      new URL(page.url()).search === new URL(url, base).search,
      `${label}: query string kept (${new URL(page.url()).search})`,
    );
  }

  const partnerProbe = async () => {
    if (mode === "demo" || mode === "live")
      await page
        .getByRole("heading", { level: 1, name: partnerName })
        .first()
        .waitFor({ timeout: 15000 })
        .catch(async (e) => {
          console.log(
            "DEBUG partner page:",
            page.url(),
            (await page.locator("body").innerText()).slice(0, 400),
          );
          throw e;
        });
  };
  await check("partner", `/manager/partner/?id=${partnerId}`, partnerProbe);
  // slash-less form (what <Link to="/manager/partner"> emits): the host adds the slash and keeps the query
  await page.goto(`/manager/partner?id=${partnerId}`);
  await partnerProbe();
  ok(true, "partner: slash-less URL reaches the same page with its id");

  await check(
    "visit",
    `/manager/visit/?id=${visitId}`,
    mode === "demo"
      ? async () => page.getByTestId("visit-status").waitFor()
      : async () =>
          page
            .locator('[role=alert], :text-matches("could not|not found|no longer", "i")')
            .first()
            .waitFor(),
  );
  await check("visit-new", `/manager/visit-new/?partnerId=${partnerId}`, async () => {
    await page.getByRole("heading", { level: 1, name: "Arrange a visit" }).waitFor();
  });

  // Malformed / missing ids never reach the API: a plain explanation instead.
  for (const bad of ["/manager/partner/", "/manager/visit/?id=../etc", "/manager/visit-new/"]) {
    await page.goto(bad);
    await page.getByTestId("missing-record").waitFor();
    ok(true, `${bad}: incomplete link explained, no crash`);
  }

  // In-app navigation produces the same URL shapes.
  // The partnership screens are hidden for now (SHOW_GROWTH), so these in-app links are only followed when shown.
  await page.goto("/manager/growth/?section=partnerships");
  await page.getByRole("heading", { level: 1 }).first().waitFor();
  if (mode === "demo" && (await page.locator('a[href*="/manager/partner"]').count())) {
    await page.locator('a[href*="/manager/partner"]').first().click();
    await page.waitForURL(/\/manager\/partner\/?\?id=/);
    ok(true, `growth -> ${new URL(page.url()).pathname}${new URL(page.url()).search}`);
    await page
      .getByRole("link", { name: /Arrange a visit|Arrange another visit/ })
      .first()
      .click();
    await page.waitForURL(/\/manager\/visit-new\/?\?partnerId=/);
    ok(true, `partner -> ${new URL(page.url()).pathname}${new URL(page.url()).search}`);
  }

  // Service worker / offline unchanged. Demo builds never register one (by design); live builds do.
  if (mode === "demo") {
    await page.goto(`/manager/partner/?id=${partnerId}`);
    ok(
      (await page.evaluate(
        async () => (await navigator.serviceWorker.getRegistrations()).length,
      )) === 0,
      "demo: no service worker is registered (as before)",
    );
  } else {
    await page.goto("/manager/");
    await page.evaluate(async () => (await navigator.serviceWorker.ready).scope);
    await page.goto(`/manager/partner/?id=${partnerId}`);
    await partnerProbe();
    const cached = await page.evaluate(async () => {
      const out = [];
      for (const k of await caches.keys())
        for (const r of await (await caches.open(k)).keys()) out.push(new URL(r.url).pathname);
      return out;
    });
    ok(
      cached.every((p) => p.startsWith("/assets/") || p === "/manager/offline.html"),
      `cache holds only assets + offline page (${cached.length} entries; no detail HTML cached)`,
    );
    await ctx.setOffline(true);
    await page.goto(`/manager/visit/?id=${visitId}`).catch(() => {});
    ok(
      await page
        .getByText(/You're offline/)
        .first()
        .isVisible()
        .catch(() => false),
      "offline: detail URL shows the honest offline page",
    );
    await ctx.setOffline(false);
  }

  ok(errors.length === 0, `no page errors ${errors.join("; ")}`);
  await browser.close();
  console.log(failures ? `\n${failures} FAILED` : "\nALL PASSED");
  process.exit(failures ? 1 : 0);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
