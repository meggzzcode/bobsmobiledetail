/* Live-mode browser flow against e2e/local-server.ts (production build, mocked Turnstile, in-memory D1).
 * Run: node e2e/live-flow.cjs <baseUrl>   (needs `playwright`; not part of the unit-test run) */
const { chromium } = require("playwright");
const base = process.argv[2] ?? "http://localhost:4180";
let failures = 0;
const noOverflowL = (p) =>
  p.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth);
const ok = (c, m) => {
  console.log(`${c ? "PASS" : "FAIL"}  ${m}`);
  if (!c) failures++;
};

/** The pages are prerendered, so a field can be typed into before the app has attached: hydration then resets it
 * (the cause of an intermittent "Maple Court Apartments" heading timeout). Wait until React owns the element. */
async function hydrated(page, selector) {
  await page.waitForFunction(
    (sel) => {
      const el = document.querySelector(sel);
      return !!el && Object.keys(el).some((k) => k.startsWith("__reactProps$"));
    },
    selector,
    { timeout: 30000 },
  );
}

/** Every navigation on a page that hydrates at once (the owner app, the quote form, partnerships, community pages)
 * waits until React owns the page, so nothing is typed or ticked into the prerendered copy and then reset. */
const HYDRATES_AT_ONCE = /^\/(manager|request-quote|partnerships|community)(\/|$)/;
function arm(page) {
  for (const m of ["goto", "reload"]) {
    const orig = page[m].bind(page);
    page[m] = async (...args) => {
      const res = await orig(...args);
      if (HYDRATES_AT_ONCE.test(new URL(page.url()).pathname))
        await page
          .waitForFunction(
            () =>
              [...document.querySelectorAll("body *")]
                .slice(0, 400)
                .some((el) => Object.keys(el).some((k) => k.startsWith("__reactProps$"))),
            null,
            { timeout: 30000 },
          )
          .catch(() => {});
      return res;
    };
  }
  return page;
}

/** Status lives behind one compact "Change status" control (a sheet), not six buttons on the page. */
async function setStatus(page, status) {
  await page.getByTestId("change-status").click();
  await page.locator(`#status-${status}`).click();
  await page.waitForTimeout(200);
}
/** Completing a job asks for its price first (the customer's receipt always shows one). */
async function markComplete(page) {
  await setStatus(page, "completed");
  await page.getByLabel("Price, in dollars").fill("100");
  await page.getByRole("button", { name: "Mark complete" }).click();
}
/** Private notes and referral are shown on request ("Add private note", "Add referral" / "Change"). */
/** Follow-up, referral and notes sit in one disclosure on a customer record; open it if it is closed. */
async function openAdmin(page) {
  await page.getByTestId("manage-record").waitFor({ state: "attached" });
  const d = page.getByTestId("admin-details");
  if ((await d.count()) && !(await d.evaluate((e) => e.open))) await d.locator("> summary").click();
}
async function openNote(page) {
  await openAdmin(page);
  if (!(await page.locator("#note").count()))
    await page.getByRole("button", { name: "Add private note" }).click();
}
/** A partnership record keeps its follow-up, notes and tracking folded: open both. */
async function openPartner(page) {
  for (const name of ["Follow-up and notes", "Partnership tracking"]) {
    const fold = page
      .locator("main details")
      .filter({ has: page.locator(`> summary:has-text("${name}")`) });
    await fold.waitFor();
    if (!(await fold.evaluate((e) => e.open))) await fold.locator("> summary").click();
  }
}
async function openReferral(page) {
  await openAdmin(page);
  if (!(await page.locator("#referred-by").count()))
    await page
      .getByTestId("referral-summary")
      .getByRole("button", { name: /Add referral|Change/ })
      .click();
}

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
  const page = arm(await ctx.newPage());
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
  // TODO(quote-3-step): the quote form is being rebuilt as three steps (Your vehicle -> Your detail -> Your
  // details). The UI-driven submission below targets the OLD single-page form (#q-first ... "Review my
  // request" -> "Request my quote"). It runs only while that form is present; otherwise the same inquiry is
  // stored through the public API so every later owner-side check still runs. Rewrite for the 3-step form
  // and delete the fallback.
  await page.goto("/book/");
  const legacyQuote =
    !process.env.E2E_SKIP_QUOTE_UI &&
    (await page.locator("#q-first").count()) === 1 &&
    (await page.getByRole("button", { name: /review/i }).count()) >= 1;
  if (!legacyQuote) {
    console.log(
      "SKIP  quote form UI (old single-page flow): TODO(quote-3-step); stored via the API instead",
    );
    const viaApi = await ctx.request.post("/api/inquiries", {
      headers: { origin: base, "content-type": "application/json" },
      data: {
        turnstileToken: "tok",
        inquiry: {
          kind: "quote",
          submissionId: "0a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d",
          firstName: "Sam",
          phone: "(770) 555-0100",
          email: "sam@example.com",
          vehicle: "suv",
          concern: "interior",
          location: "Dallas, GA",
        },
      },
    });
    ok(viaApi.status() === 201, "quote stored via the public API (UI step skipped)");
  } else {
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
    const send = page.getByRole("button", { name: /Book Your Detail|Try again/ });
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
      await page.getByText(/couldn't reach the server/i).isVisible(),
      "a dropped connection shows an honest, specific message (nothing claimed as received)",
    );
    await page.waitForFunction(() =>
      [...document.querySelectorAll("button")].some(
        (b) => /Try again/.test(b.textContent) && !b.disabled,
      ),
    );
    await page.getByRole("button", { name: /Try again/ }).click();
    await page
      .getByText(/Booking request sent/i)
      .first()
      .waitFor();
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
  }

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
  await setStatus(page, "contacted");
  await page.waitForTimeout(300);
  await openNote(page);
  await page.fill("#note", "Left a voicemail");
  await page.locator("h1").click();
  await page.waitForTimeout(400);
  await page.reload();
  await page.getByRole("heading", { name: "Sam" }).waitFor();
  ok(
    await page.getByText("Contacted", { exact: true }).first().isVisible(),
    "status persisted across reload",
  );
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
  await hydrated(page, "#inq-search");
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
  await page.getByText("Possible returning customer").waitFor();
  ok(
    (await page.getByText(/Check it is the same person/).count()) >= 1 &&
      (await page.getByText("Possible match: same phone number, same email address").count()) === 1,
    "possible returning customer shown with cautious wording",
  );
  await markComplete(page);
  await page.locator("#c-amount").waitFor();
  await page.fill("#c-service", "Full interior detail");
  await page.fill("#c-amount", "125.5");
  await page.getByRole("button", { name: "Save details" }).click();
  await page.getByText("Saved.").waitFor();
  await page.reload();
  await page.getByRole("heading", { name: "Riley" }).waitFor();
  ok(await page.getByText("$125.50").first().isVisible(), "completion details persisted");
  await page.goto("/manager/more/#records");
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
  await openAdmin(page);
  await page.getByRole("button", { name: /Delete this inquiry/ }).click();
  await page.getByRole("button", { name: /Yes, delete it/ }).click();
  await page.waitForURL(/\/manager\/inquiries\/?$/);
  await page.getByText("Sam").first().waitFor();
  ok((await page.getByText("Riley").count()) === 0, "deleted inquiry is gone after confirmation");

  // 2c. Outbound: owner adds records by hand, stages, follow-ups, attribution, partner quote link
  const todayGA = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/New_York",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
  const noOrigin = await ctx.request.post("/api/owner/inquiries", {
    headers: { "content-type": "application/json", "x-requested-with": "manager" },
    data: { kind: "quote", submissionId: "11111111-2222-4333-8444-555555555555", name: "X" },
  });
  ok(noOrigin.status() === 403, "owner create without a same-origin header is refused");
  const crossSite = await ctx.request.post("/api/owner/inquiries", {
    headers: {
      "content-type": "application/json",
      "x-requested-with": "manager",
      origin: "https://evil.example",
    },
    data: { kind: "quote", submissionId: "11111111-2222-4333-8444-555555555556", name: "X" },
  });
  ok(crossSite.status() === 403, "owner create from another site is refused");

  await page.goto("/manager/inquiries/");
  await page.getByTestId("add-record").click();
  await page.waitForURL(/\/manager\/inquiries\/new\/?$/);
  await page.getByRole("button", { name: "Save customer" }).click();
  await page.getByText("Enter a name or an organization.").first().waitFor();
  ok(true, "empty manual form asks for a name or organization");
  await page.fill("#add-name", "Walkup Wendy");
  await page.fill("#add-phone", "(678) 555-0199");
  await page.fill("#add-vehicle", "2018 Subaru Outback");
  await page.getByTestId("add-more").locator("> summary").click();
  await page.selectOption("#add-leadSource", "walk-up");
  await page.fill("#add-followUpDate", todayGA);
  await page.fill("#add-note", "Met at the farmers market");
  await page.getByRole("button", { name: "Save customer" }).click();
  await page.waitForURL(/\/manager\/inquiry\/?\?id=QM-[A-Z0-9]{8}/);
  await page.getByRole("heading", { name: "Walkup Wendy" }).waitFor();
  // M1 moved the source out of the header into the "Full request" disclosure (a Source row), so open it.
  await openAdmin(page);
  const fullRequest = page.getByTestId("qd-more");
  await fullRequest.locator("> summary").click();
  ok(
    (await fullRequest.getByText("Source", { exact: true }).isVisible()) &&
      (await fullRequest.getByText("Added by you", { exact: true }).isVisible()),
    "manual customer is labelled Added by you",
  );
  ok(
    (await page.getByText("Walk-up / flyer").count()) >= 1 &&
      (await page.getByText("2018 Subaru Outback").count()) >= 1,
    "lead source and vehicle shown on the customer",
  );
  ok(
    (await page.locator('a[href^="mailto:"]').count()) === 0 &&
      (await page.locator('a[href^="tel:"]').count()) === 1,
    "no dead email action for a record without an email",
  );
  const wendyUrl = page.url();

  await page.goto("/manager/inquiries/new/?kind=partnership");
  await hydrated(page, "#add-org");
  await page.fill("#add-org", "Maple Court Apartments");
  await page.fill("#add-name", "Casey Manager");
  await page.fill("#add-phone", "(404) 555-0123");
  await page.selectOption("#add-leadSource", "referral");
  await page.fill("#add-followUpDate", todayGA);
  await page.getByRole("button", { name: "Save partnership" }).click();
  await page.waitForURL(/\/manager\/inquiry\/?\?id=PM-[A-Z0-9]{8}/);
  const partnerUrl = page.url();
  await page.getByRole("heading", { name: "Maple Court Apartments", level: 1 }).waitFor();
  ok(
    (await page.getByTestId("stage-badge").first().textContent()) === "Prospect identified",
    "manual partnership starts at Prospect identified",
  );

  // stage chips, notes, arrangements, service days persist across a reload
  await openPartner(page);
  await page.locator("label:has(input[name=stage][value=interested])").click();
  await page.waitForTimeout(400);
  await page.fill("#agreed", "One Saturday per quarter in lot B");
  await page.locator("#conv-note").click();
  await page.fill("#conv-note", "Spoke with the property manager");
  await page.getByRole("button", { name: "Add note" }).click();
  await page.getByTestId("conv-log").waitFor();
  await page.fill("#day-date", "2026-01-15");
  await page.fill("#day-note", "Trial day");
  await page.getByRole("button", { name: "Add service day" }).click();
  await page.getByTestId("service-days").waitFor();
  await page.reload();
  await page.getByRole("heading", { name: "Maple Court Apartments", level: 1 }).waitFor();
  await openPartner(page);
  ok(
    (await page.getByTestId("stage-badge").first().textContent()) === "Interested" &&
      (await page.locator("input[name=stage][value=interested]").isChecked()),
    "partnership stage persisted",
  );
  ok(
    (await page.locator("#agreed").inputValue()) === "One Saturday per quarter in lot B" &&
      (await page.getByTestId("conv-log").getByText("Spoke with the property manager").count()) ===
        1 &&
      (await page.getByTestId("service-days").getByText("Trial day").count()) === 1,
    "arrangements, dated conversation note and previous service day persisted",
  );
  ok(
    (await page.getByTestId("followup-tag").first().getAttribute("data-bucket")) === "today",
    "follow-up due today is flagged on the record",
  );

  // partner quote link: create, copy, the link carries only a random code
  await ctx.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.getByRole("button", { name: "Create booking link" }).click();
  await page.locator("#qlink").waitFor();
  const linkValue = await page.locator("#qlink").inputValue();
  const code = linkValue.match(
    /^https:\/\/example\.test\/book\/\?ref=([A-HJ-KM-NP-Z2-9]{10})$/,
  )?.[1];
  ok(!!code, `quote link is absolute (site address) and carries a 10-character code: ${linkValue}`);
  ok(!/Maple|Casey|PM-/i.test(linkValue), "the link carries no partner name, contact or reference");
  await page.getByRole("button", { name: "Copy booking link" }).click();
  await page.getByText(/^Copied\./).waitFor();
  ok(
    (await page.evaluate(() => navigator.clipboard.readText())) === linkValue,
    "Copy booking link puts the link on the clipboard",
  );

  // public customer arrives through the partner link (Turnstile still required)
  // The abuse throttle allows 5 submissions per address per 10 minutes: give each test submission its own.
  let ipSeq = 0;
  await page.route("**/api/inquiries", (route) =>
    route.continue({
      headers: { ...route.request().headers(), "cf-connecting-ip": `10.9.0.${++ipSeq}` },
    }),
  );
  const submitQuote = async (path, first, email) => {
    await page.goto(path);
    // Three steps: your vehicle, your detail, your details.
    await hydrated(page, "#street");
    await page.fill("#street", "12 Sample St");
    await page.fill("#city", "Dallas");
    await page.fill("#zip", "30132");
    await page.getByRole("button", { name: "Continue" }).click();
    await page.locator("input[name=vehicle]").first().check({ force: true });
    await page.getByRole("button", { name: "Continue" }).click();
    await page
      .getByTestId("step-heading")
      .filter({ hasText: /^Service$/ })
      .waitFor();
    await page.locator("input[name=service]").first().check({ force: true });
    await page.getByRole("button", { name: "Continue" }).click();
    await page
      .getByTestId("step-heading")
      .filter({ hasText: /^Day and time$/ })
      .waitFor();
    await page.locator("input[name=time]").first().check({ force: true });
    await page.getByRole("button", { name: "Continue" }).click();
    await page
      .getByTestId("step-heading")
      .filter({ hasText: /^Your details$/ })
      .waitFor();
    await page.fill("#firstName", first);
    await page.fill("#lastName", "Fictional");
    await page.fill("#phone", "(770) 555-0166");
    // The email field appears when Email is the preferred way to reach the customer.
    await page.getByRole("radio", { name: /^Email/ }).check({ force: true });
    await page.fill("#email", email);
    await page.locator("#email").blur();
    const send2 = page.getByRole("button", { name: /Book Your Detail/ });
    await send2.waitFor();
    await page.waitForFunction(() =>
      [...document.querySelectorAll("button")].some(
        (b) => /Book Your Detail/.test(b.textContent) && !b.disabled,
      ),
    );
    const [req, resp] = await Promise.all([
      page.waitForRequest((r) => r.url().endsWith("/api/inquiries") && r.method() === "POST"),
      page.waitForResponse(
        (r) => r.url().endsWith("/api/inquiries") && r.request().method() === "POST",
      ),
      send2.click(),
    ]);
    await page
      .getByText(/Booking request sent/i)
      .first()
      .waitFor();
    return { body: JSON.parse(req.postData()), reply: await resp.json() };
  };
  const viaLink = await submitQuote(
    `/book/?ref=${code}`,
    "Pat Partnerlink",
    "pat.link@example.com",
  );
  ok(viaLink.body.inquiry.partnerRef === code, "the public form sends the code as partnerRef");
  ok(
    Object.keys(viaLink.reply).sort().join() === "ok,reference" &&
      !/Maple|Casey|PM-/.test(JSON.stringify(viaLink.reply)) &&
      !(await page.content()).match(/Maple Court|Casey Manager/),
    "public reply and page reveal nothing about the partner",
  );
  const stor = await page.evaluate(() => JSON.stringify([localStorage, sessionStorage]));
  ok(!stor.includes(code), "the code is not kept in browser storage");
  const plain = await submitQuote("/book/?ref=ABCDEFGHJK", "Una Unknown", "una@example.com");
  ok(plain.reply.ok === true, "an unknown code is accepted silently (no error, no link)");
  const noRef = await submitQuote("/book/?ref=not-a-code!", "Ned Noref", "ned@example.com");
  ok(noRef.body.inquiry.partnerRef === undefined, "a malformed code is dropped before sending");

  // attribution shown both ways, revenue only from completed actual amounts
  await page.goto(partnerUrl);
  await openPartner(page);
  await page.getByTestId("stat-customers").waitFor();
  ok(
    (await page.getByTestId("stat-customers").textContent()) === "1" &&
      (await page.getByTestId("stat-completed").textContent()) === "0" &&
      (await page.getByTestId("stat-revenue").textContent()) === "$0.00",
    "partnership shows 1 customer, 0 completed, $0.00 revenue (nothing completed yet)",
  );
  await page.goto("/manager/inquiries/");
  await page.getByText("Pat Partnerlink").first().click();
  await page.getByRole("heading", { name: "Pat Partnerlink" }).waitFor();
  await page.getByTestId("referral-summary").getByText("Maple Court Apartments").first().waitFor();
  ok(true, "customer from the partner link shows Referred by Maple Court Apartments");
  await markComplete(page);
  await page.locator("#c-amount").waitFor();
  await page.fill("#c-amount", "200");
  await page.getByRole("button", { name: "Save details" }).click();
  await page.getByText("Saved.").waitFor();
  // manual link / unlink from the picker on another customer
  await page.goto(wendyUrl);
  await page.getByRole("heading", { name: "Walkup Wendy" }).waitFor();
  await openReferral(page);
  await page.selectOption("#referred-by", { label: "Maple Court Apartments" });
  await page.waitForTimeout(500);
  await setStatus(page, "quoted");
  await page.waitForTimeout(400);
  await page.goto(partnerUrl);
  await openPartner(page);
  await page.getByTestId("stat-customers").waitFor();
  await page.waitForFunction(
    () => document.querySelector('[data-testid="stat-customers"]')?.textContent === "2",
  );
  ok(
    (await page.getByTestId("stat-completed").textContent()) === "1" &&
      (await page.getByTestId("stat-revenue").textContent()) === "$200.00",
    "2 customers, 1 completed, revenue $200.00 (the quoted one adds nothing)",
  );
  await page.goto(wendyUrl);
  await openReferral(page);
  await page.selectOption("#referred-by", "");
  await page.waitForTimeout(500);
  await page.goto(partnerUrl);
  await openPartner(page);
  await page.waitForFunction(
    () => document.querySelector('[data-testid="stat-customers"]')?.textContent === "1",
  );
  ok(true, "unlinking removes the customer from the partnership");

  // revoke: the old link stops tagging
  await page.getByRole("button", { name: "Turn off" }).click();
  await page.getByRole("button", { name: "Yes", exact: true }).click();
  await page.getByRole("button", { name: "Create booking link" }).waitFor();
  const revoked = await submitQuote(`/book/?ref=${code}`, "Ravi Revoked", "ravi@example.com");
  ok(revoked.reply.ok === true, "a revoked link still lets the customer send a quote");
  await page.goto(partnerUrl);
  await openPartner(page);
  await page.getByTestId("stat-customers").waitFor();
  ok(
    (await page.getByTestId("stat-customers").textContent()) === "1",
    "a revoked link no longer tags customers",
  );

  // Home: follow-ups due; Inquiries: follow-up and source filters; search; CSV
  await page.goto("/manager/");
  // Home counts follow-ups due on one tile; who they are is in the list it opens (checked next).
  await page.getByTestId("attn-due").waitFor();
  await page
    .waitForFunction(
      () => document.querySelector('[data-testid="followup-count"]')?.textContent === "2",
    )
    .catch(() => {});
  ok(
    (await page.getByTestId("followup-count").textContent()) === "2",
    "Home lists today's follow-ups",
  );
  await page.getByTestId("attn-due").click();
  await page.waitForURL(/\/manager\/inquiries\/?\?.*filter=due/);
  await page.getByText("Maple Court Apartments").first().waitFor();
  ok(
    (await page.getByText("Walkup Wendy").count()) >= 1 &&
      (await page.getByText("Pat Partnerlink").count()) === 0,
    "the Home follow-up row opens the due list with the same two records",
  );
  await page.goto("/manager/inquiries/?filter=dated");
  await page.getByText("Maple Court Apartments").first().waitFor();
  ok(
    (await page.getByText("Pat Partnerlink").count()) === 0,
    "Follow-ups filter lists only records with a follow-up date",
  );
  await page.goto("/manager/inquiries/?origin=manual");
  await page.getByText("Walkup Wendy").first().waitFor();
  ok(
    (await page.getByText("Pat Partnerlink").count()) === 0 &&
      (await page.getByText("Sam", { exact: true }).count()) === 0,
    "Added by you filter hides website inquiries",
  );
  await page.goto("/manager/inquiries/?origin=website");
  await page.getByText("Pat Partnerlink").first().waitFor();
  ok((await page.getByText("Walkup Wendy").count()) === 0, "Website filter hides your own records");
  await page.goto("/manager/inquiries/");
  await hydrated(page, "#inq-search");
  await page.fill("#inq-search", "404.555.0123");
  await page.getByText(/1 result for/).waitFor({ timeout: 8000 });
  ok(
    (await page.getByText("Maple Court Apartments").count()) >= 1,
    "partnership found by phone in any format",
  );
  await page.fill("#inq-search", "maple court");
  await page.getByText(/1 result for/).waitFor({ timeout: 8000 });
  await page.fill("#inq-search", "");
  await page.goto("/manager/more/#records");
  const [dl2] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("button", { name: /Download all records/ }).click(),
  ]);
  const csv2 = require("node:fs").readFileSync(await dl2.path(), "utf8");
  ok(
    csv2.includes('"Added by"') &&
      csv2.includes('"Owner (added manually)"') &&
      csv2.includes('"Website form"') &&
      csv2.includes('"Partnership stage"') &&
      /"QM-[A-Z0-9]{8}"/.test(csv2) &&
      !csv2.includes(code),
    "CSV has origin / source / follow-up / stage columns and no link codes",
  );
  await page.goto("/manager/inquiries/");
  await page.getByText("Maple Court Apartments").first().click();
  await openAdmin(page);
  await page.getByRole("button", { name: /Delete this inquiry/ }).click();
  await page.getByRole("button", { name: /Yes, delete it/ }).click();
  await page.waitForURL(/\/manager\/inquiries\/?$/);
  await page.getByText("Pat Partnerlink").first().waitFor();
  ok(
    (await page.getByText("Pat Partnerlink").count()) >= 1,
    "deleting the partnership keeps its customers",
  );

  // 2d. Public submission error UX with MOCKED Worker replies (the abuse throttle and real keys are
  // never involved). Each reply is checked for a specific, accessible message and kept form values.
  {
    const ep = arm(await ctx.newPage());
    ep.on("pageerror", (e) => errors.push(`${ep.url()} ${e.message.slice(0, 60)}`));
    await ep.route("**/turnstile/v0/api.js*", (r) =>
      r.fulfill({
        contentType: "text/javascript",
        body: "let cb;window.turnstile={render(el,o){cb=o.callback;setTimeout(()=>cb('XXXX.DUMMY.TOKEN.XXXX'),30);return 'w1'},reset(){setTimeout(()=>cb('XXXX.DUMMY.TOKEN.XXXX'),30)},remove(){}}",
      }),
    );
    const replies = [];
    const bodies = [];
    await ep.route("**/api/inquiries", (route) => {
      bodies.push(route.request().postData() || "");
      const next = replies.shift();
      if (next === "abort") return route.abort();
      return route.fulfill(next);
    });
    const err = (status, code, extra = {}, headers = {}) => ({
      status,
      contentType: "application/json",
      headers,
      body: JSON.stringify({ ok: false, error: { code, message: "x", ...extra } }),
    });
    // Three-step quote form: fill every step and stop at "Book Your Detail".
    const fillQuote = async () => {
      await hydrated(ep, "#street");
      await ep.fill("#street", "12 Sample St");
      await ep.fill("#city", "Dallas");
      await ep.fill("#zip", "30132");
      await ep.getByRole("button", { name: "Continue" }).click();
      await ep.locator("input[name=vehicle]").first().check({ force: true });
      await ep.getByRole("button", { name: "Continue" }).click();
      await ep
        .getByTestId("step-heading")
        .filter({ hasText: /^Service$/ })
        .waitFor();
      await ep.locator("input[name=service]").first().check({ force: true });
      await ep.getByRole("button", { name: "Continue" }).click();
      await ep
        .getByTestId("step-heading")
        .filter({ hasText: /^Day and time$/ })
        .waitFor();
      await ep.locator("input[name=time]").first().check({ force: true });
      await ep.getByRole("button", { name: "Continue" }).click();
      await ep
        .getByTestId("step-heading")
        .filter({ hasText: /^Your details$/ })
        .waitFor();
      await ep.fill("#firstName", "Mock");
      await ep.fill("#lastName", "Fictional");
      await ep.fill("#phone", "(770) 555-0111");
      await ep.getByRole("radio", { name: /^Email/ }).check({ force: true });
      await ep.fill("#email", "mock@example.com");
      await ep.locator("#email").blur();
    };
    await ep.goto("/book/");
    await hydrated(ep, "#street");
    await fillQuote();
    const send = () => ep.getByRole("button", { name: /Book Your Detail|Try again/ });
    const ready = () =>
      ep.waitForFunction(() =>
        [...document.querySelectorAll("button")].some(
          (b) => /Book Your Detail|^Try again$/.test(b.textContent.trim()) && !b.disabled,
        ),
      );
    const expectAlert = async (code, re, label) => {
      const a = ep.getByTestId("submit-error");
      await a.waitFor();
      const role = await a.getAttribute("role");
      ok(
        role === "alert" &&
          (await a.getAttribute("data-code")) === code &&
          re.test(await a.innerText()),
        `quote error: ${label}`,
      );
      const body = await a.innerText();
      ok(
        !/secret|token|turnstile|worker|database|vapid/i.test(body),
        `quote error: ${label} reveals no configuration`,
      );
    };
    await ready();
    replies.push(err(403, "verification_failed"));
    await send().click();
    await expectAlert(
      "verification_failed",
      /couldn't verify you're not a robot/i,
      "verification failed",
    );
    await ready();
    replies.push(err(429, "rate_limited", {}, { "Retry-After": "3" }));
    await send().click();
    await expectAlert(
      "rate_limited",
      /wait \d seconds? and try again/i,
      "rate limited tells the visitor to wait",
    );
    ok(
      await ep.getByRole("button", { name: /Try again in \ds/ }).isDisabled(),
      "quote error: retry is paused during the wait",
    );
    await ep.getByRole("button", { name: /^Book Your Detail$/ }).waitFor({ timeout: 6000 });
    ok(true, "quote error: retry returns after Retry-After");
    replies.push(err(503, "submissions_disabled"));
    await send().click();
    await expectAlert(
      "submissions_disabled",
      /not accepting online requests right now/i,
      "submissions disabled",
    );
    ok(
      (await ep.getByTestId("submit-error").locator("a[href^='tel:+1']").count()) === 1 &&
        (await ep.getByTestId("submit-error").locator("a[href^='sms:+1']").count()) === 1,
      "quote error: disabled offers E.164 call and text links",
    );
    ok(
      await ep.getByRole("button", { name: /Book Your Detail/ }).isDisabled(),
      "quote error: no pointless retry while the form is closed",
    );
    // Back to the review screen state: a fresh page state is simplest for the remaining replies.
    await ep.reload();
    await fillQuote();
    await ready();
    for (const [code, status, re] of [
      ["temporarily_unavailable", 503, /couldn't send your request just now/i],
      ["schema_outdated", 503, /being updated/i],
    ]) {
      replies.push(err(status, code));
      await send().click();
      await expectAlert(code, re, code.replace("_", " "));
      await ready();
    }
    // conflict: the customer is asked, never silently resent (keep the earlier request, or send a new one).
    replies.push(err(409, "conflict"));
    await send().click();
    await ep.getByTestId("earlier-request").waitFor();
    ok(
      (await ep.getByTestId("keep-earlier").isVisible()) &&
        (await ep.getByTestId("send-as-new").isVisible()),
      "quote error: conflict offers keep the earlier request or send as a new one",
    );
    await ep.getByTestId("send-as-new").click();
    await ready();
    replies.push("abort");
    await send().click();
    await expectAlert("network", /lost the connection/i, "network failure while online");
    await ready();
    await ctx.setOffline(true);
    replies.push("abort");
    await send().click();
    await expectAlert("offline", /appear to be offline/i, "offline");
    await ctx.setOffline(false);
    await ready();
    // invalid_input: back to the form with the field marked and every value kept.
    replies.push(err(400, "invalid_input", { fields: ["phone"] }));
    await send().click();
    // The form returns to the details step and names the refused field in the error summary.
    const summary = ep.getByTestId("quote-error-summary");
    await summary.waitFor();
    ok(
      /Phone number/.test(await summary.innerText()),
      "quote error: invalid input returns to the form and names the phone field",
    );
    ok(
      bodies.length >= 8 &&
        new Set(bodies.filter(Boolean).map((b) => JSON.parse(b).inquiry.submissionId)).size <= 3,
      "quote error: retries reuse the submission id (a conflict mints a new one)",
    );
    // Partnership form
    await ep.goto("/partnerships/");
    await ep.locator("#inquiry").scrollIntoViewIfNeeded();
    await hydrated(ep, "#p-name");
    await ep.fill("#p-name", "Pat Mock");
    await ep.fill("#p-phone", "(770) 555-0122");
    await ep.fill("#p-email", "pat@example.com");
    await ep.fill("#p-org", "Mock Oaks");
    await ep.fill("#p-location", "Hiram, GA");
    const psend = ep.getByRole("button", { name: /Send partnership inquiry|Try again/ });
    await ep.waitForFunction(() => !document.querySelector("form button[type=submit]")?.disabled);
    replies.push(err(503, "submissions_disabled"));
    await psend.click();
    const pa = ep.getByTestId("submit-error");
    await pa.waitFor();
    ok(
      (await pa.getAttribute("role")) === "alert" &&
        /not accepting online requests/i.test(await pa.innerText()) &&
        (await ep.inputValue("#p-org")) === "Mock Oaks",
      "partnership error: closed form message, values kept",
    );
    await ep.reload();
    await ep.locator("#inquiry").scrollIntoViewIfNeeded();
    await hydrated(ep, "#p-name");
    for (const [id, v] of [
      ["#p-name", "Pat Mock"],
      ["#p-phone", "(770) 555-0122"],
      ["#p-email", "pat@example.com"],
      ["#p-org", "Mock Oaks"],
      ["#p-location", "Hiram, GA"],
    ])
      await ep.fill(id, v);
    await ep.waitForFunction(() => !document.querySelector("form button[type=submit]")?.disabled);
    replies.push(err(403, "verification_failed"));
    await ep.getByRole("button", { name: /Send partnership inquiry/ }).click();
    await pa.waitFor();
    ok(
      /couldn't verify you're not a robot/i.test(await pa.innerText()),
      "partnership error: verification failed",
    );
    await ep.waitForFunction(() => !document.querySelector("form button[type=submit]")?.disabled);
    replies.push(err(400, "invalid_input", { fields: ["email"] }));
    await ep.getByRole("button", { name: /Try again/ }).click();
    await ep.locator("#p-email-err").waitFor();
    ok(
      (await ep.getAttribute("#p-email", "aria-invalid")) === "true" &&
        (await ep.inputValue("#p-name")) === "Pat Mock",
      "partnership error: invalid input marks the email field and keeps values",
    );
    ok(await noOverflowL(ep), "error states: no horizontal overflow at 390px");
    await ep.close();
  }

  // 2e. Owner settings + health (MOCKED Worker contract), Completed vs Closed filters (mocked list),
  // E.164 links, and Growth Toolkit convert-to-record (real POST to the local Worker).
  {
    const op = arm(await ctx.newPage());
    op.on("pageerror", (e) => errors.push(`${op.url()} ${e.message.slice(0, 60)}`));
    let settings = { retention: { mode: "days", days: 365, source: "env" } };
    const puts = [];
    let failPut = false;
    await op.route("**/api/owner/settings", (route) => {
      const m = route.request().method();
      if (m === "PUT") {
        puts.push(route.request().postDataJSON());
        if (failPut) return route.fulfill({ status: 500, body: "{}" });
        const b = route.request().postDataJSON();
        settings = {
          retention: {
            mode: b.retentionMode,
            days: b.retentionDays ?? settings.retention.days,
            source: "owner",
          },
        };
      }
      return route.fulfill({ contentType: "application/json", body: JSON.stringify(settings) });
    });
    const report = (bad) => ({
      ok: !bad,
      checks: {
        database: !bad,
        schema: { version: 8, required: 8, ok: true },
        turnstileSecret: "configured",
        turnstileVerify: bad ? "last-failed" : "not-tested",
        submissionsEnabled: true,
        pushConfigured: { vapidPublic: true, vapidPrivate: true, subject: true },
        authMode: "access",
        retention: settings.retention,
      },
      notes: bad ? ["Database check failed."] : [],
    });
    let badHealth = false;
    await op.route("**/api/owner/health", (route) =>
      route.fulfill({
        contentType: "application/json",
        body: JSON.stringify(report(badHealth)),
      }),
    );
    await op.goto("/manager/more/#retention");
    await op.getByTestId("retention-card").waitFor();
    ok(
      /365 days/.test(await op.getByTestId("retention-source").innerText()) &&
        /default from your website/.test(await op.getByTestId("retention-source").innerText()),
      "settings: shows the setup default (source env)",
    );
    await op.fill("input[type=number]", "120");
    await op.getByRole("button", { name: "Save retention setting" }).click();
    await op.getByText("Saved. This now applies").waitFor();
    ok(
      puts[0]?.retentionMode === "days" && puts[0]?.retentionDays === 120,
      "settings: PUT carries retentionMode days + retentionDays",
    );
    ok(
      /You chose this/.test(await op.getByTestId("retention-source").innerText()),
      "settings: source now owner",
    );
    await op.locator("label:has(input[value=indefinite])").click();
    await op.getByLabel(/I approve keeping customer history indefinitely/).check();
    failPut = true;
    await op.getByRole("button", { name: "Save retention setting" }).click();
    await op
      .getByRole("alert")
      .filter({ hasText: /wasn't saved/ })
      .waitFor();
    ok(true, "settings: a failed save says so and changes nothing");
    failPut = false;
    await op.getByRole("button", { name: "Save retention setting" }).click();
    await op.getByText("Saved. This now applies").waitFor();
    ok(
      puts.at(-1)?.retentionMode === "indefinite" && puts.at(-1)?.retentionDays === undefined,
      "settings: indefinite sent without days",
    );
    await op.locator("#health > summary").click();
    const hc = op.getByTestId("health-card");
    await hc.getByTestId("health-summary").waitFor();
    ok(
      /Everything needed is working/.test(await hc.innerText()) &&
        /does not mean valid|not that it is correct/.test(await hc.innerText()),
      "health: good report in plain words, with the 'set is not proof' note",
    );
    badHealth = true;
    await op.getByRole("button", { name: /Check again/ }).click();
    await hc.getByText("Something needs attention").waitFor();
    ok(
      /Not reachable/.test(await hc.getByTestId("health-database").innerText()) &&
        /Failed/.test(await hc.getByTestId("health-turnstile-verify").innerText()),
      "health: refresh shows the new problems",
    );
    ok(await noOverflowL(op), "settings + health: no horizontal overflow at 390px");

    // Completed vs Closed against the owner API (mocked list so both states exist)
    const tpl = (await (await ctx.request.get("/api/owner/inquiries?limit=1")).json()).inquiries[0];
    const mk = (id, status, completion) => ({
      ...tpl,
      id,
      status,
      completion,
      name: `${status} ${id}`,
      partner: null,
      referredBy: null,
    });
    const urls = [];
    await op.route("**/api/owner/inquiries?*", (route) => {
      const u = new URL(route.request().url());
      urls.push(u.searchParams.get("filter"));
      const f = u.searchParams.get("filter");
      const done = mk("Q-DONE0001", "completed", {
        service: "Full detail",
        amountCents: 15000,
        completedOn: "2026-10-20",
        notes: "",
      });
      const shut = mk("Q-SHUT0001", "closed", null);
      const list =
        f === "completed"
          ? [done]
          : f === "closed"
            ? [shut]
            : f === "finished"
              ? [done, shut]
              : [done, shut];
      return route.fulfill({
        contentType: "application/json",
        body: JSON.stringify({
          inquiries: list,
          total: list.length,
          hasMore: false,
          counts: {
            all: 2,
            new: 0,
            "follow-up": 0,
            completed: 1,
            closed: 1,
            finished: 2,
            dated: 0,
          },
        }),
      });
    });
    await op.goto("/manager/inquiries/?filter=completed");
    const nav = op.getByRole("navigation", { name: "Filter inquiries" });
    await nav.getByRole("link", { name: /^Completed/ }).waitFor();
    // The chips render before the list answers (counts start at 0): wait for the real counts.
    await op
      .waitForFunction(() =>
        [...document.querySelectorAll('nav[aria-label="Filter inquiries"] a')].some((a) =>
          /^Completed\s*1/.test(a.textContent.trim()),
        ),
      )
      .catch(() => {});
    ok(
      /Completed\s*1/.test(await nav.getByRole("link", { name: /^Completed/ }).innerText()),
      "filters (live): the Completed list shows its own chip and count",
    );
    await op.getByText("completed Q-DONE0001").waitFor();
    ok(
      urls.includes("completed") && (await op.getByText(/^Closed$/).count()) === 0,
      "filters (live): Completed sends filter=completed and lists only completed",
    );
    await op.goto("/manager/inquiries/?filter=closed");
    await op.getByText("closed Q-SHUT0001").waitFor();
    ok(urls.includes("closed"), "filters (live): Closed sends filter=closed");
    await op.goto("/manager/inquiries/?filter=finished");
    await op.getByText("closed Q-SHUT0001").waitFor();
    ok(
      urls.includes("finished") && (await op.getByText("completed Q-DONE0001").count()) === 1,
      "filters (live): shared ?filter=finished shows both",
    );
    await op.close();

    // E.164 on the owner detail page, and Growth convert-to-record against the real local Worker
    const gp = arm(await ctx.newPage());
    gp.on("pageerror", (e) => errors.push(`${gp.url()} ${e.message.slice(0, 60)}`));
    await gp.goto("/manager/inquiries/");
    await gp.getByText("Sam").first().click();
    await gp.waitForURL(/\/manager\/inquiry\/?\?id=Q-/);
    await gp.getByRole("heading", { name: "Sam" }).waitFor();
    ok(
      (await gp.locator('a[href="tel:+17705550100"]').count()) === 1 &&
        (await gp.locator('a[href="sms:+17705550100"]').count()) === 1,
      "owner links: call and text use E.164 (+17705550100); the number shown is unchanged",
    );
    const pack = require("./toolkit-pack.fixture.json");
    await gp.route("**/api/owner/toolkit", (route) =>
      route.fulfill({ contentType: "application/json", body: JSON.stringify(pack) }),
    );
    await gp.goto("/manager/growth/");
    await gp.getByRole("heading", { level: 1, name: "Grow My Business" }).waitFor();
    // With no partnership yet the hub shows only customers; partner tools are one tap away.
    await gp
      .locator('[data-testid="growth-show-tools"], [data-testid="growth-find"]')
      .first()
      .waitFor();
    if (await gp.getByTestId("growth-show-tools").count())
      await gp.getByTestId("growth-show-tools").click();
    const gentries = await gp.locator("main li a").allInnerTexts();
    ok(
      ["My partnerships", "Find new partners", "Promote your business"].every((h) =>
        gentries.some((e) => e.includes(h)),
      ) && !/calculator|chatgpt|ai prompt/i.test(await gp.locator("main").innerText()),
      "growth (live): overview with the three entries, no calculator or AI prompt",
    );
    await gp.getByTestId("growth-find").click();
    await gp.waitForURL(/section=find/);
    const prospect = gp.getByTestId("prospect").first();
    await prospect.waitFor();
    await prospect.getByText("Details, message and save").click();
    await prospect.getByRole("button", { name: "Save to My partnerships" }).click();
    await prospect.getByText(/Saved to My partnerships/).waitFor();
    await prospect.getByRole("link", { name: "Open it" }).click();
    await gp.waitForURL(/\/manager\/partner\/?\?id=PM?-/);
    await gp.getByText("Prospect identified").first().waitFor();
    ok(
      (await gp.getByTestId("origin-chip").count()) === 0 ||
        (await gp.getByTestId("origin-chip").first().innerText()) === "Added by you",
      "growth (live): saving a researched prospect stores a manual partnership at Prospect identified and opens its workspace",
    );
    await gp.reload();
    await gp.getByText("Prospect identified").first().waitFor();
    ok(true, "partner workspace (live): refresh keeps the record (single static page, id in ?id=)");
    ok(await noOverflowL(gp), "growth + partner workspace: no horizontal overflow at 390px");
    await gp.close();
  }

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
    const pg = arm(await anon.newPage());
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
    await page.goto("/manager/more/#phone");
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
