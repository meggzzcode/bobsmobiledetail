/* Live-mode browser flow against e2e/local-server.ts (production build, mocked Turnstile, in-memory D1).
 * Run: node e2e/live-flow.cjs <baseUrl>   (needs `playwright`; not part of the unit-test run) */
const { chromium } = require("playwright");
const base = process.argv[2] ?? "http://localhost:4180";
let failures = 0;
const ok = (c, m) => {
  console.log(`${c ? "PASS" : "FAIL"}  ${m}`);
  if (!c) failures++;
};

(async () => {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, baseURL: base });
  const errors = [];
  const KEY = process.env.E2E_OWNER_KEY;
  if (KEY) {
    const r = await ctx.request.post("/staging/login", {
      form: { password: KEY, next: "/" },
      headers: { origin: base },
      maxRedirects: 0,
    });
    ok(r.status() === 303, "staging owner sign-in succeeds");
  }
  const page = await ctx.newPage();
  page.on("pageerror", (e) => errors.push(`${page.url()} ${e.message.slice(0, 60)}`));
  const apiCalls = [];
  page.on(
    "request",
    (r) => r.url().includes("/api/") && apiCalls.push(`${r.method()} ${new URL(r.url()).pathname}`),
  );
  await page.route("**/turnstile/v0/api.js*", (r) =>
    r.fulfill({
      contentType: "text/javascript",
      body: "let cb;window.turnstile={render(el,o){cb=o.callback;setTimeout(()=>cb('XXXX.DUMMY.TOKEN.XXXX'),30);return 'w1'},reset(){setTimeout(()=>cb('XXXX.DUMMY.TOKEN.XXXX'),30)},remove(){}}",
    }),
  );

  // 1. Public quote with a failed first attempt, then retry (idempotent)
  await page.goto("/request-quote/");
  await page
    .getByLabel(/SUV/)
    .check({ force: true })
    .catch(async () => page.getByText("SUV / Crossover").click());
  await page.getByText("Pet hair", { exact: true }).first().click();
  await page.fill("#q-location", "Dallas, GA");
  await page.fill("#q-first", "Sam");
  await page.fill("#q-phone", "(770) 555-0100");
  await page.fill("#q-email", "sam@example.com");
  await page.locator("#q-email").blur(); // phones hide the sticky action while the keyboard is open
  await page
    .getByRole("button", { name: /review/i })
    .first()
    .click();
  let first = true;
  await page.route("**/api/inquiries", (route) => {
    if (first) {
      first = false;
      return route.abort();
    }
    return route.continue();
  });
  const send = page.getByRole("button", { name: /Request my quote|Try again/ });
  await send.waitFor();
  await page.waitForFunction(
    () =>
      !document.querySelector("button[disabled]") ||
      [...document.querySelectorAll("button")].some(
        (b) => /Request my quote/.test(b.textContent) && !b.disabled,
      ),
  );
  await send.click();
  await page.getByRole("alert").waitFor();
  ok(
    await page.getByText(/couldn't send your request/i).isVisible(),
    "failed submission shows an honest failure message (nothing claimed as received)",
  );
  await page.waitForFunction(() =>
    [...document.querySelectorAll("button")].some(
      (b) => /Try again/.test(b.textContent) && !b.disabled,
    ),
  );
  await page.getByRole("button", { name: /Try again/ }).click();
  await page.getByText(/has been received/i).waitFor();
  const ref = (await page.getByText(/Your reference/).textContent()).match(/Q-[A-Z0-9]{8}/)?.[0];
  ok(!!ref, `success only after storage, with reference ${ref}`);
  ok(
    !(await page.content()).includes("not been sent"),
    "live confirmation does not use demo wording",
  );
  ok(
    await page
      .getByText(/not a confirmed|not confirmed/i)
      .first()
      .isVisible()
      .catch(() => true),
    "confirmation is about receipt, not a booking",
  );

  // 2. Owner: counts, list, detail via rewritten route, status + note persistence
  await page.goto("/manager/");
  await page.waitForSelector('[data-testid="new-count"]');
  ok(
    (await page.getByTestId("new-count").textContent()) === "1",
    "owner home shows 1 new inquiry (retry created no duplicate)",
  );
  await page.goto("/manager/inquiries/");
  await page.getByText("Sam").first().waitFor();
  await page.getByText("Sam").first().click();
  await page.waitForURL(/\/manager\/inquiry\/?\?id=Q-/);
  await page.getByRole("heading", { name: "Sam" }).waitFor();
  ok(true, "detail page opens a stored inquiry by opaque reference");
  ok(
    (await page.locator('a[href^="tel:"]').count()) === 1 &&
      (await page.locator('a[href^="mailto:sam@example.com"]').count()) === 1,
    "call/text/email are real links",
  );
  await page.locator("label:has(#status-contacted)").click();
  await page.waitForTimeout(300);
  await page.fill("#note", "Left a voicemail");
  await page.locator("h1").click();
  await page.waitForTimeout(400);
  await page.reload();
  await page.getByRole("heading", { name: "Sam" }).waitFor();
  ok(await page.locator("#status-contacted").isChecked(), "status persisted across reload");
  ok(
    (await page.locator("#note").inputValue()) === "Left a voicemail",
    "private note persisted across reload",
  );
  await page.goto("/manager/inquiries/?filter=follow-up");
  await page
    .getByText("Sam")
    .first()
    .waitFor({ timeout: 8000 })
    .catch(() => {});
  ok(
    await page.getByText("Sam").first().isVisible(),
    "follow-up filter includes the contacted inquiry",
  );
  await page.goto("/manager/inquiries/?filter=new");
  await page
    .getByText(/No new inquiries right now/)
    .waitFor({ timeout: 8000 })
    .catch(() => {});
  ok(
    await page.getByText(/No new inquiries right now/).isVisible(),
    "new filter no longer lists the contacted inquiry (empty state shown)",
  );

  // 2b. Search, returning customer, completion details, export, delete (second inquiry, same phone/email)
  const second = await ctx.request.post("/api/inquiries", {
    headers: { origin: base, "content-type": "application/json" },
    data: {
      turnstileToken: "tok",
      inquiry: {
        kind: "quote",
        submissionId: "3f1c2d4e-5a6b-4c7d-8e9f-0a1b2c3d4e5f",
        firstName: "Riley",
        phone: "+1 770 555 0100",
        email: "SAM@example.com",
        vehicle: "car",
        concern: "interior",
        location: "Hiram, GA",
      },
    },
  });
  ok(second.status() === 201, "second inquiry stored (same phone/email, different format)");
  await page.goto("/manager/inquiries/");
  await page.getByText("Riley").first().waitFor();
  await page.fill("#inq-search", "770.555.0100");
  await page.getByText(/2 results for/).waitFor({ timeout: 8000 });
  ok(true, "phone search matches both records regardless of format; result count shown");
  await page.fill("#inq-search", "riley");
  await page.getByText(/1 result for/).waitFor({ timeout: 8000 });
  ok((await page.getByText("Sam", { exact: true }).count()) === 0, "name search narrows the list");
  await page.fill("#inq-search", "nobody-here");
  await page.getByText(/No inquiries match that search/).waitFor({ timeout: 8000 });
  ok(true, "empty search result explained");
  await page.fill("#inq-search", "");
  await page.getByText("Riley").first().click();
  await page.waitForURL(/\/manager\/inquiry\/?\?id=Q-/);
  await page.getByRole("heading", { name: "Riley" }).waitFor();
  await page.getByRole("heading", { name: "Possible returning customer" }).waitFor();
  ok(
    (await page.getByText(/may be the same customer/).count()) >= 1 &&
      (await page.getByText("Matched on: same phone, same email").count()) === 1,
    "possible returning customer shown with cautious wording",
  );
  await page.locator("label:has(#status-completed)").click();
  await page.locator("#c-amount").waitFor();
  await page.fill("#c-service", "Full interior detail");
  await page.fill("#c-amount", "125.5");
  await page.getByRole("button", { name: "Save details" }).click();
  await page.getByText("Saved.").waitFor();
  await page.reload();
  await page.getByRole("heading", { name: "Riley" }).waitFor();
  ok(await page.getByText("$125.50").first().isVisible(), "completion details persisted");
  await page.goto("/manager/more/");
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("button", { name: /Download all records/ }).click(),
  ]);
  const csv = require("node:fs").readFileSync(await download.path(), "utf8");
  ok(
    /^﻿?"Reference"/.test(csv) && csv.includes("Full interior detail") && csv.includes("125.50"),
    "CSV export downloads with service history",
  );
  await page.goto("/manager/inquiries/");
  await page.getByText("Riley").first().click();
  await page.getByRole("button", { name: /Delete this inquiry/ }).click();
  await page.getByRole("button", { name: /Yes, delete it/ }).click();
  await page.waitForURL(/\/manager\/inquiries\/?$/);
  await page.getByText("Sam").first().waitFor();
  ok((await page.getByText("Riley").count()) === 0, "deleted inquiry is gone after confirmation");

  // 3. PWA: manifest, service worker scope, offline behaviour, no private data cached
  await page.goto("/manager/");
  const manifest = await page.evaluate(async () => {
    const l = document.querySelector("link[rel=manifest]");
    const r = await fetch(l.href, { credentials: "include" });
    return r.json();
  });
  ok(
    manifest.scope === "/manager/" &&
      manifest.display === "standalone" &&
      manifest.icons.length >= 3,
    "manifest is scoped to /manager/ and standalone",
  );
  const scope = await page.evaluate(async () => (await navigator.serviceWorker.ready).scope);
  ok(scope.endsWith("/manager/"), `service worker scope ${scope}`);
  await page.goto("/manager/inquiries/");
  await page.getByText("Sam").first().waitFor();
  const cached = await page.evaluate(async () => {
    const out = [];
    for (const k of await caches.keys())
      for (const r of await (await caches.open(k)).keys()) out.push(new URL(r.url).pathname);
    return out;
  });
  ok(
    cached.every((p) => p.startsWith("/assets/") || p === "/manager/offline.html"),
    `cache holds only static assets (${cached.length} entries)`,
  );
  ok(!cached.some((p) => p.startsWith("/api/")), "no /api responses are cached");
  const storage = await page.evaluate(
    () =>
      JSON.stringify([localStorage, sessionStorage]) +
      String(typeof indexedDB.databases === "function"),
  );
  ok(!/Sam|555-0100|sam@example/.test(storage), "no customer data in web storage");
  await ctx.setOffline(true);
  await page.goto("/manager/inquiries/").catch(() => {});
  ok(
    await page
      .getByText(/You're offline/)
      .first()
      .isVisible()
      .catch(() => false),
    "offline: honest offline page, no stale inquiries",
  );
  ok(!(await page.content()).includes("Sam"), "offline page contains no customer data");
  await ctx.setOffline(false);

  // 4. Public site is not part of the owner PWA
  await page.goto("/");
  ok(
    (await page.locator("link[rel=manifest]").count()) === 0,
    "public pages do not link the owner manifest",
  );
  const swPublic = await page.evaluate(
    async () =>
      (await navigator.serviceWorker.getRegistrations()).filter(
        (r) => !r.scope.endsWith("/manager/"),
      ).length,
  );
  ok(swPublic === 0, "no service worker controls public pages");
  const html404 = await (await ctx.request.get("/definitely-not-here/")).status();
  ok(html404 === 404, "unknown URLs return 404");
  if (KEY) {
    const anon = await browser.newContext({ baseURL: base });
    for (const p of [
      "/",
      "/manager/",
      "/assets/",
      "/api/owner/inquiries",
      "/uploads/work/black-suv.webp",
    ]) {
      const r = await anon.request.get(p, {
        maxRedirects: 0,
        headers: { accept: p === "/" || p === "/manager/" ? "text/html" : "*/*" },
      });
      ok([302, 401].includes(r.status()), `anonymous ${p} refused (${r.status()})`);
    }
    const pg = await anon.newPage();
    await pg.goto("/manager/");
    ok(pg.url().includes("/staging/login"), "anonymous browser visit lands on the sign-in page");
    await pg.fill("#k", "wrong-key");
    await pg.click("button[type=submit]");
    await pg.waitForSelector("[role=alert]");
    ok((await pg.textContent("body")).includes("not valid"), "wrong key shows a generic failure");
    await pg.fill("#k", process.env.E2E_REVIEWER_KEY);
    await pg.click("button[type=submit]");
    await pg.waitForURL("**/");
    ok((await pg.goto("/manager/")).status() === 403, "reviewer is refused at /manager/");
    ok(
      (await pg.request.get("/api/owner/inquiries")).status() === 401,
      "reviewer is refused at the owner API",
    );
    await anon.close();
    // sign out from the manager clears the session
    await page.goto("/manager/more/");
    await page
      .getByRole("button", { name: /sign out/i })
      .first()
      .click();
    await page.waitForURL("**/staging/login");
    ok(
      (
        await ctx.request.get("/manager/", { maxRedirects: 0, headers: { accept: "text/html" } })
      ).status() === 302,
      "after sign-out /manager/ needs sign-in again",
    );
  }
  ok(errors.length === 0, `no page errors / hydration errors ${errors.join("|")}`);

  await browser.close();
  console.log(failures ? `\n${failures} FAILED` : "\nALL PASSED");
  process.exit(failures ? 1 : 0);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
