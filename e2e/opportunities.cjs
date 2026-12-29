/* Customer opportunities: seven owner journeys against the REAL Worker code (e2e/local-server.ts: in-memory D1 shim,
 * staging session sign-in, mocked Turnstile, test clock) on a staging-style build with the live backend.
 *
 *   E2E_STAGING=1 E2E_ROOT=<staging-like build>/.output/public PORT=5300 node_modules/.bin/jiti e2e/local-server.ts
 *   E2E_OWNER_KEY=<owner key printed by the server> node e2e/opportunities.cjs http://localhost:5300 [--axe=<axe.min.js>] [--shots=<dir>]
 *
 * The build is the same one the quote-server-errors script uses (VITE_APP_ENV=staging + a dummy Turnstile key).
 * It needs a FRESH server (an empty database): journey F checks the empty state first. All customers, phones and
 * emails are fictional. The clock only moves FORWARD through the journeys (the local harness's /__e2e/advance):
 *   T0   F empty state, A repeat customer, seed the quotes, the multi-reason customer and a community visit
 *   T0+9 B outstanding quote (snooze, then the clock passes the snooze), C consolidated card
 *   T0+70 D previous partner, E outreach restriction, G mobile owner widths
 * Nothing is sent anywhere; the Worker stays closed to the public (SUBMISSIONS_ENABLED is the harness default
 * of the local test Worker only, never a real environment). Exit code 1 on any FAIL. */
const { chromium } = require("playwright");
const fs = require("node:fs");

const argv = process.argv.slice(2);
const base = argv.find((a) => !a.startsWith("--")) ?? "http://localhost:5300";
const axePath = argv.find((a) => a.startsWith("--axe="))?.slice(6) ?? process.env.E2E_AXE ?? "";
const shotDir = argv.find((a) => a.startsWith("--shots="))?.slice(8) ?? "";
const OWNER_KEY = process.env.E2E_OWNER_KEY ?? "e2e-owner-key-" + "o".repeat(30);
const AXE = axePath && fs.existsSync(axePath) ? fs.readFileSync(axePath, "utf8") : "";
let failures = 0;
const ok = (c, m) => {
  console.log(`${c ? "PASS" : "FAIL"}  ${m}`);
  if (!c) failures++;
};

/* ---------------------------------------------------------------------------------------------- clock and dates */
const georgia = new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York" });
const addDays = (iso, n) =>
  new Date(Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10) + n))
    .toISOString()
    .slice(0, 10);
const serverNow = async () =>
  new Date((await (await fetch(`${base}/__e2e/advance?minutes=0`)).json()).now);
const gaToday = async () => georgia.format(await serverNow());
async function advanceDays(n) {
  const mins = Math.round(n * 1440);
  await fetch(`${base}/__e2e/advance?minutes=${mins}`);
}
/** Moves the Worker's clock to noon (Georgia-safe) of the given day offset from now, forward only. */
async function advanceToDay(isoDate) {
  const t = await gaToday();
  const diff = Math.round((Date.parse(isoDate) - Date.parse(t)) / 86400000);
  if (diff > 0) await advanceDays(diff);
}

/* ---------------------------------------------------------------------------------------------- browser helpers */
const noOverflow = (p) =>
  p.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth);

/** Prerendered pages: wait until React owns the page before typing or tapping (see e2e/live-flow.cjs). */
function arm(page) {
  for (const m of ["goto", "reload"]) {
    const orig = page[m].bind(page);
    page[m] = async (...args) => {
      const res = await orig(...args);
      if (/^\/manager(\/|$)/.test(new URL(page.url()).pathname))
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

let browser;
const contexts = [];
async function owner(width = 390, height = 844, opts = {}) {
  const ctx = await browser.newContext({
    viewport: { width, height },
    isMobile: width < 500,
    hasTouch: width < 500,
    reducedMotion: "reduce",
    baseURL: base,
  });
  contexts.push(ctx);
  const r = await ctx.request.post("/staging/login", {
    form: { password: OWNER_KEY, next: "/" },
    headers: { origin: base },
    maxRedirects: 0,
  });
  if (r.status() !== 303) throw new Error(`owner sign-in failed (${r.status()})`);
  // The browser's own clock follows the Worker's, so "today" in the page is the Worker's today.
  await ctx.clock.install({ time: await serverNow() });
  await ctx.clock.resume();
  const page = arm(await ctx.newPage());
  const errors = [];
  page.on("pageerror", (e) => errors.push(`${page.url()} ${e.message.slice(0, 80)}`));
  const posts = [];
  page.on("request", (q) => {
    if (q.method() !== "GET" && q.url().includes("/api/"))
      posts.push(`${q.method()} ${new URL(q.url()).pathname}`);
  });
  if (opts.noMotionPrefs !== true) await page.emulateMedia({ reducedMotion: "reduce" });
  return { ctx, page, errors, posts };
}

const api = async (ctx, method, path, data) => {
  const res = await ctx.request.fetch(path, {
    method,
    headers: { origin: base, "x-requested-with": "manager", "content-type": "application/json" },
    ...(data !== undefined ? { data } : {}),
  });
  return { status: res.status(), json: await res.json().catch(() => null) };
};

const shot = async (page, name) => {
  if (!shotDir) return;
  fs.mkdirSync(shotDir, { recursive: true });
  await page.screenshot({ path: `${shotDir}/${name}.png`, fullPage: true });
};
const axeRun = async (page, label) => {
  if (!AXE) return;
  await page.evaluate(AXE);
  const v = await page.evaluate(() =>
    axe
      .run(document, { runOnly: ["wcag2a", "wcag2aa", "wcag21aa", "best-practice"] })
      .then((x) => x.violations.map((i) => `${i.id}:${i.nodes.length}`)),
  );
  ok(v.length === 0, `axe ${label}${v.length ? ` -> ${v.join(",")}` : ""}`);
};

/* ---------------------------------------------------------------------------------------------- fictional seeding */
let seq = 0;
const uuid = () => crypto.randomUUID();
async function addCustomer(ctx, name, phone, vehicle, email = "") {
  const r = await api(ctx, "POST", "/api/owner/inquiries", {
    kind: "quote",
    submissionId: uuid(),
    name,
    phone,
    email,
    vehicle,
  });
  if (r.status !== 201) throw new Error(`seed ${name}: ${r.status} ${JSON.stringify(r.json)}`);
  return r.json.inquiry.id;
}
async function completeJob(ctx, id, daysAgo, service = "Interior refresh", amount = 150) {
  const r = await api(ctx, "PATCH", `/api/owner/inquiries/${id}`, {
    status: "completed",
    completion: { service, amount, completedOn: addDays(await gaToday(), -daysAgo), notes: "" },
  });
  if (r.status !== 200) throw new Error(`complete ${id}: ${r.status} ${JSON.stringify(r.json)}`);
}
/** The owner's communicated price (the website estimate is never used). */
async function giveQuote(ctx, id, cents) {
  const a = await api(ctx, "PUT", `/api/owner/inquiries/${id}/quote`, {
    serviceId: "interior-refresh",
    finalExplicit: true,
    finalCents: cents,
  });
  const b = await api(ctx, "POST", `/api/owner/inquiries/${id}/quote/communicate`, {});
  if (a.status !== 200 || b.status !== 200) throw new Error(`quote ${id}: ${a.status} ${b.status}`);
}
/** A website request through the public API (keeps the website's own price snapshot). */
async function websiteRequest(ctx, firstName, phone, extra = {}) {
  const pr = await (await ctx.request.get("/api/public/pricing")).json();
  const r = await ctx.request.post("/api/inquiries", {
    headers: { origin: base, "content-type": "application/json" },
    data: {
      turnstileToken: "tok",
      inquiry: {
        kind: "quote",
        submissionId: uuid(),
        firstName,
        phone,
        email: "",
        vehicle: "suv",
        makeModel: "Honda Pilot",
        concerns: ["interior"],
        conditionChoice: "everyday",
        serviceId: "interior-refresh",
        extras: [],
        city: "Dallas",
        zip: "30132",
        additionalVehicle: false,
        recurring: false,
        pricingVersion: pr.pricingVersion,
        estimateSeen: null,
        contactPreference: "text",
        ...extra,
      },
    },
  });
  if (r.status() !== 201) throw new Error(`website request ${firstName}: ${r.status()}`);
  return (await r.json()).reference;
}
const opps = async (ctx, q = "") => (await api(ctx, "GET", `/api/owner/opportunities${q}`)).json;
const names = (o) => o.cards.map((c) => c.name);

/* ---------------------------------------------------------------------------------------------- UI helpers */
const card = (page, name) => page.getByTestId("opportunity-card").filter({ hasText: name });
async function openList(page, query = "") {
  await page.goto(`/manager/opportunities/${query}`);
  await page.getByRole("heading", { level: 1, name: "Customer opportunities" }).waitFor();
  await page
    .getByTestId("opportunity-list")
    .or(page.getByTestId("opportunities-empty"))
    .or(page.getByText("Nothing in this group right now."))
    .first()
    .waitFor({ timeout: 15000 });
}
async function openMenu(page, name) {
  await page.getByRole("button", { name: `More actions for ${name}` }).click();
}
async function pickMenu(page, name, item) {
  await openMenu(page, name);
  await page.getByRole("menuitem", { name: item }).click();
}
const sheet = (page) => page.getByTestId("sheet");

(async () => {
  browser = await chromium.launch();
  const o = await owner();
  const { ctx, page, errors, posts } = o;
  const T0 = await gaToday();
  console.log(
    `   (Worker date at start: ${T0}; axe ${AXE ? "on" : "off: pass --axe= or E2E_AXE"})`,
  );

  /* ============================================================================ F. empty, production-like database */
  {
    const l = await opps(ctx);
    ok(
      l.cards.length === 0 && l.counts.all === 0,
      "F  a fresh database has no opportunities (API)",
    );
    await openList(page);
    const empty = page.getByTestId("opportunities-empty");
    await empty.waitFor();
    const t = (await empty.innerText()).replace(/\s+/g, " ").trim();
    ok(
      t ===
        "No customer opportunities right now. As you complete jobs and give prices, relevant opportunities will appear here. Add customer View inquiries Find new partners",
      `F  exact empty state: "${t}"`,
    );
    ok(
      (await page.getByTestId("opportunity-card").count()) === 0 &&
        (await page.locator('nav[aria-label="Filter opportunities"]').count()) === 0,
      "F  no cards and no filter chips",
    );
    ok(
      /^\/manager\/inquiries\/new\/?$/.test(
        (await empty.getByRole("link", { name: "Add customer" }).getAttribute("href")) ?? "",
      ),
      "F  Add customer links to the new-customer form",
    );
    ok(
      !/demo|sample|fictional/i.test(await page.locator("main").innerText()),
      "F  no demo or sample labelling on the live empty state",
    );
    await page.goto("/manager/");
    await page.locator("main").waitFor();
    await page.waitForTimeout(800);
    ok(
      !/customer opportunit/i.test(await page.locator("main").innerText()),
      "F  Home shows no opportunities line while there are none",
    );
    await openList(page);
    await axeRun(page, "F empty state (390)");
    await shot(page, "F-empty-390");
  }

  /* ============================================================================ A. repeat business */
  const adaId = await addCustomer(ctx, "Ada Fictional", "(770) 555-0101", "Honda Civic");
  await completeJob(ctx, adaId, 100);
  const benId = await addCustomer(ctx, "Ben Fictional", "(770) 555-0102", "Ford F-150");
  await completeJob(ctx, benId, 120, "Full detail", 220);
  {
    await openList(page);
    const ada = card(page, "Ada Fictional");
    await ada.waitFor();
    const text = (await ada.innerText()).replace(/\s+/g, " ");
    ok(
      /Returning customer/.test(text) && /Last service 100 days ago/.test(text),
      "A  repeat customer card with a plain reason",
    );
    ok(
      /Honda Civic/.test(text) && /Interior refresh/.test(text),
      "A  vehicle and last service shown",
    );
    ok(/\$150 recorded/.test(text), "A  recorded amount shown only because the owner recorded one");
    await axeRun(page, "A list (390)");
    await shot(page, "A-list-390");

    // Opening the phone app records nothing.
    const before = posts.length;
    await ada
      .getByRole("link", { name: /Call Ada|Text Ada/ })
      .first()
      .click({ noWaitAfter: true })
      .catch(() => {});
    await page.waitForTimeout(500);
    const after = await opps(ctx);
    ok(
      posts.slice(before).filter((p) => /opportunities/.test(p)).length === 0 &&
        names(after).includes("Ada Fictional"),
      "A  opening Call/Text sends no opportunity request and the card is still there",
    );
    await page.reload();
    await card(page, "Ada Fictional").waitFor();
    ok(true, "A  after reload the card is still listed (contact alone recorded nothing)");

    // View customer: detail sheet.
    await card(page, "Ada Fictional")
      .getByRole("link", { name: /View customer/ })
      .click();
    await sheet(page).waitFor();
    const d = (await page.getByTestId("opportunity-detail").innerText()).replace(/\s+/g, " ");
    ok(
      /Why this is an opportunity/.test(d) &&
        /Last service 100 days ago/.test(d) &&
        /Things to discuss/.test(d),
      "A  detail explains why and what to discuss",
    );
    ok(/does not record anything/.test(d), "A  detail says contact does not record anything");
    await axeRun(page, "A detail sheet (390)");
    await shot(page, "A-detail-390");
    await page.keyboard.press("Escape");
    await sheet(page).waitFor({ state: "detached" });

    // Mark as reached out (explicit) persists across a reload.
    await pickMenu(page, "Ada Fictional", "Mark as reached out");
    await page.getByTestId("action-reached").waitFor();
    await axeRun(page, "A reached-out sheet (390)");
    await page.getByRole("button", { name: "Yes, I reached out" }).click();
    await page.getByTestId("opportunity-outcome").waitFor();
    ok(
      /Marked as reached out: Ada Fictional/.test(
        await page.getByTestId("opportunity-outcome").innerText(),
      ),
      "A  confirmation after Mark as reached out",
    );
    ok((await card(page, "Ada Fictional").count()) === 0, "A  the card leaves the list");
    await page.reload();
    await openList(page);
    ok((await card(page, "Ada Fictional").count()) === 0, "A  reached-out persists across reload");
    ok(!names(await opps(ctx)).includes("Ada Fictional"), "A  and in the API");
    const ada2 = await api(ctx, "GET", `/api/owner/inquiries/${adaId}`);
    ok(
      ada2.json.inquiry.name === "Ada Fictional" && ada2.json.inquiry.status === "completed",
      "A  the customer record itself is unchanged",
    );

    // Arrange appointment (prefilled), save, appears in Schedule, opportunity resolved.
    await pickMenu(page, "Ben Fictional", "Arrange appointment");
    await sheet(page).waitFor();
    await page.getByTestId("appt-customer").waitFor();
    ok(
      /Ben Fictional/.test(await page.getByTestId("appt-customer").innerText()),
      "A  appointment form is for Ben (customer prefilled)",
    );
    ok(
      (await page.locator("#ap-vehicle").inputValue()) === "Ford F-150",
      "A  vehicle prefilled from the customer",
    );
    ok(
      (await page.locator("#ap-price").inputValue()) === "",
      "A  no price carried over from the earlier job",
    );
    const day = addDays(await gaToday(), 1);
    await page.locator("#ap-date").fill(day);
    await page.locator("#ap-start").fill("10:00");
    await page.locator("#ap-end").fill("11:00");
    await page.locator("#ap-service").fill("Interior refresh");
    await page.getByRole("button", { name: "Save appointment" }).click();
    await page.getByTestId("after-change").waitFor();
    ok(
      /Appointment saved/.test(await page.getByTestId("after-change").innerText()),
      "A  appointment saved",
    );
    await page.getByRole("button", { name: "Done" }).click();
    await sheet(page).waitFor({ state: "detached" });
    await page.waitForTimeout(500);
    const afterAppt = await opps(ctx);
    ok(
      !names(afterAppt).includes("Ben Fictional"),
      "A  opportunity resolved once the appointment is saved",
    );
    await page.reload();
    await openList(page);
    ok((await card(page, "Ben Fictional").count()) === 0, "A  and stays resolved after reload");
    const sched = await api(ctx, "GET", `/api/owner/schedule?from=${day}&to=${addDays(day, 1)}`);
    ok(
      JSON.stringify(sched.json).includes("Ben Fictional"),
      "A  the appointment is in the Schedule (API)",
    );
    await page.goto("/manager/schedule/");
    await page.getByRole("button", { name: /^(This week|Week)$/ }).click();
    await page
      .getByText("Ben Fictional")
      .first()
      .waitFor({ timeout: 15000 })
      .catch(() => {});
    ok(
      (await page.getByText("Ben Fictional").count()) > 0,
      "A  the appointment shows on the Schedule page",
    );
    ok(errors.length === 0, `A  no page errors ${errors.join("|")}`);
  }

  /* ---------------------------------------------------------------------------- seed the later journeys (at T0) */
  // B: an outstanding quote (from a website request, so a website price exists) and a second one.
  const cyRef = await websiteRequest(ctx, "Cy Fictional", "(770) 555-0103");
  const cyInq = (await api(ctx, "GET", `/api/owner/inquiries/${cyRef}`)).json.inquiry;
  const websiteTotal = cyInq.pricing?.totalCents ?? cyInq.pricing?.serviceCents ?? null;
  await giveQuote(ctx, cyRef, 19000);
  const deeId = await addCustomer(ctx, "Dee Fictional", "(770) 555-0104", "Subaru Outback");
  await giveQuote(ctx, deeId, 27500);
  // C: one record, two reasons (asked about regular care + long since the last job).
  const fayRef = await websiteRequest(ctx, "Fay Fictional", "(770) 555-0105", { recurring: true });
  await api(ctx, "PATCH", `/api/owner/inquiries/${fayRef}`, { status: "contacted" });
  await completeJob(ctx, fayRef, 100, "Full detail", 240);
  // D: a partner with a community visit tomorrow (booked and confirmed), completed after the clock passes it.
  const partnerId = (
    await api(ctx, "POST", "/api/owner/inquiries", {
      kind: "partnership",
      submissionId: uuid(),
      name: "Pat Manager",
      phone: "(770) 555-0199",
      org: "Maple Court Apartments",
      location: "Dallas, GA",
      stage: "active",
    })
  ).json.inquiry.id;
  const svc = {
    name: "Express Interior Refresh",
    description: "Vacuum and wipe-down.",
    suitability: "Cars and small SUVs.",
    priceCents: 6500,
    durationMin: 45,
    bufferMin: 15,
    setupMin: 0,
    packMin: 0,
  };
  const comm = (await api(ctx, "POST", `/api/owner/partners/${partnerId}/community/activate`, {}))
    .json;
  const cid = comm.settings?.communityId ?? comm.communityId;
  const visitDay = addDays(await gaToday(), 1);
  const visit = (
    await api(ctx, "POST", "/api/owner/visits", {
      partnerId,
      localDate: visitDay,
      startTime: "12:00",
      endTime: "14:00",
      deadlineLocalDate: await gaToday(),
      deadlineTime: "23:00",
      service: svc,
      publicArrival: "Park by the clubhouse.",
      idempotencyKey: `e2e-opp-${uuid().slice(0, 12)}`,
    })
  ).json.visit;
  const pubVisit = (await (await ctx.request.get(`/api/public/community/${cid}`)).json()).visits[0];
  const req = await ctx.request.post(
    `/api/public/community/${cid}/visits/${pubVisit.visitId}/requests`,
    {
      headers: { origin: base, "content-type": "application/json" },
      data: {
        slotIndex: 0,
        name: "Resident Fictional",
        phone: "(770) 555-0166",
        vehicle: "Honda Civic",
        suitableConfirmed: true,
        requestId: uuid(),
        turnstileToken: "tok",
      },
    },
  );
  const conf = await api(ctx, "POST", `/api/owner/visits/${visit.id}/confirm`, {});
  ok(
    req.status() === 201 && conf.status === 200,
    `D  seed: visit booked and confirmed (${req.status()}, ${conf.status})`,
  );

  // The clock passes the visit, then the community job is completed (the visit becomes Completed).
  await advanceDays(2);
  {
    const s = await api(
      ctx,
      "GET",
      `/api/owner/schedule?from=${visitDay}&to=${addDays(visitDay, 1)}`,
    );
    const appt = (s.json.visits ?? [])
      .flatMap((v) => v.appointments ?? [])
      .find((a) => /Resident Fictional/.test(a.customerName ?? ""));
    const done = appt
      ? await api(ctx, "POST", `/api/owner/appointments/${appt.id}/complete`, {
          service: "Express Interior Refresh",
          amountCents: 6500,
          idempotencyKey: `e2e-done-${uuid().slice(0, 12)}`,
        })
      : { status: 0 };
    ok(done.status === 200, `D  seed: the community visit is completed (${done.status})`);
  }

  /* ============================================================================ B. outstanding quote */
  await advanceDays(7); // T0+9: the quotes are 9 days old (quote threshold: 7 days)
  const B = await owner();
  {
    const p = B.page;
    await openList(p);
    const cy = card(p, "Cy Fictional");
    await cy.waitFor();
    const t = (await cy.innerText()).replace(/\s+/g, " ");
    ok(
      /Price/.test(t) && /Price given 9 days ago/.test(t),
      `B  quote reason with its age: ${t.slice(0, 90)}`,
    );
    ok(/\$190(\.00)?\b/.test(t), "B  the owner's communicated price ($190) is shown");
    if (websiteTotal)
      ok(
        !t.includes(`$${(websiteTotal / 100).toFixed(0)}`) || websiteTotal === 19000,
        `B  the website estimate ($${(websiteTotal / 100).toFixed(0)}) is not shown on the card`,
      );
    ok(
      /Price given/.test(await p.getByTestId("opportunity-list").locator("li").first().innerText()),
      "B  quotes come first (highest priority)",
    );
    await shot(p, "B-quote-390");

    // Snooze both quotes (In 7 days); Dee also gets an appointment while snoozed.
    await pickMenu(p, "Cy Fictional", "Remind me later");
    await p.getByTestId("action-snooze").waitFor();
    await axeRun(p, "B snooze sheet (390)");
    await p.getByRole("button", { name: /In 7 days/ }).click();
    await p.getByTestId("action-snooze").getByRole("button", { name: "Remind me later" }).click();
    await p.getByTestId("opportunity-outcome").waitFor();
    ok((await card(p, "Cy Fictional").count()) === 0, "B  snoozed: the card disappears");
    await pickMenu(p, "Dee Fictional", "Remind me later");
    await p.getByRole("button", { name: /In 7 days/ }).click();
    await p.getByTestId("action-snooze").getByRole("button", { name: "Remind me later" }).click();
    await p.getByTestId("opportunity-outcome").waitFor();
    await p.reload();
    await openList(p);
    ok(
      (await card(p, "Cy Fictional").count()) === 0 &&
        (await card(p, "Dee Fictional").count()) === 0,
      "B  both stay hidden after reload",
    );
    const day = addDays(await gaToday(), 3);
    const appt = await api(B.ctx, "POST", "/api/owner/appointments", {
      inquiryId: deeId,
      localDate: day,
      startTime: "09:00",
      endTime: "10:00",
      service: "Interior refresh",
      vehicle: "Subaru Outback",
      idempotencyKey: `e2e-dee-${uuid().slice(0, 12)}`,
    });
    ok(appt.status === 201, `B  Dee books an appointment while snoozed (${appt.status})`);

    // The snooze ends: only the customer who is still eligible comes back.
    await advanceDays(8);
    await p.reload();
    await openList(p);
    ok(
      (await card(p, "Cy Fictional").count()) === 1,
      "B  when the snooze ends the still-outstanding quote returns",
    );
    ok(
      (await card(p, "Dee Fictional").count()) === 0,
      "B  a quote that got an appointment does not return",
    );
    ok(B.errors.length === 0, `B  no page errors ${B.errors.join("|")}`);
  }
  await B.ctx.close();

  /* ============================================================================ C. consolidated card */
  {
    const C = await owner();
    const p = C.page;
    await openList(p);
    const list = await opps(C.ctx);
    const faysCards = list.cards.filter((c) => c.name.startsWith("Fay"));
    ok(faysCards.length === 1, "C  one customer, one card (reasons are consolidated)");
    const fay = card(p, "Fay Fictional");
    await fay.waitFor();
    const t = (await fay.innerText()).replace(/\s+/g, " ");
    ok(
      /asked about regular care/.test(t) && /Also: Last service \d+ days ago/.test(t),
      `C  primary reason plus the other as "Also": ${t.slice(0, 140)}`,
    );
    ok(
      (await p.getByTestId("opportunity-card").filter({ hasText: "Fay Fictional" }).count()) === 1,
      "C  not a second card for the second reason",
    );
    await shot(p, "C-multi-390");
    await fay.getByRole("link", { name: /View customer/ }).click();
    await sheet(p).waitFor();
    const reasons = await p.locator("#opp-why").locator("..").locator("li").count();
    // The second reason ("Last service N days ago") is already inside the main one, so it is not repeated.
    ok(reasons === 1, `C  detail shows one reason line, not the same words twice (${reasons})`);
    await axeRun(p, "C detail (390)");
    await p.keyboard.press("Escape");
    await sheet(p).waitFor({ state: "detached" });
    // Act on the main reason only.
    await pickMenu(p, "Fay Fictional", "Dismiss");
    await p.getByTestId("action-dismiss").waitFor();
    await p.getByTestId("action-dismiss").getByRole("button", { name: "Dismiss" }).click();
    await p.getByTestId("opportunity-outcome").waitFor();
    await p.reload();
    await openList(p);
    const fay2 = card(p, "Fay Fictional");
    ok(
      (await fay2.count()) === 1,
      "C  after dismissing the main reason the customer stays (the other reason remains)",
    );
    const t2 = (await fay2.innerText()).replace(/\s+/g, " ");
    ok(
      /Last service \d+ days ago/.test(t2) &&
        !/asked about regular care/.test(t2) &&
        !/Also:/.test(t2),
      `C  now only the other reason is left: ${t2.slice(0, 100)}`,
    );
    ok(C.errors.length === 0, `C  no page errors ${C.errors.join("|")}`);
    await C.ctx.close();
  }

  /* ============================================================================ D. previous partner */
  await advanceDays(62); // the last community visit is then more than 60 days ago
  {
    const D = await owner();
    const p = D.page;
    await openList(p);
    const mc = card(p, "Maple Court Apartments");
    await mc.waitFor();
    const t = (await mc.innerText()).replace(/\s+/g, " ");
    ok(
      /Previous partner/.test(t) && /Last community visit/.test(t),
      `D  previous partner card: ${t.slice(0, 100)}`,
    );
    ok(!/\$\d/.test(t), "D  no money shown for a partner");
    await mc.getByRole("link", { name: /View customer/ }).click();
    await sheet(p).waitFor();
    const link = p
      .getByTestId("opportunity-detail")
      .getByRole("link", { name: "View existing record" });
    const href = await link.getAttribute("href");
    ok(
      /\/manager\/partner\/?\?id=PM-/.test(href ?? ""),
      `D  links to the My Partnerships record (${href})`,
    );
    ok(
      (await p
        .getByTestId("opportunity-detail")
        .getByRole("button", { name: "Arrange appointment" })
        .count()) === 0,
      "D  no private-appointment action for a partner",
    );
    await shot(p, "D-partner-390");
    await link.click();
    await p
      .getByRole("heading", { level: 1, name: /Maple Court Apartments/ })
      .waitFor({ timeout: 15000 });
    ok(true, "D  the link opens the partner's record");
    // Proposing another visit suppresses the opportunity.
    const nextDay = addDays(await gaToday(), 10);
    const v2 = await api(D.ctx, "POST", "/api/owner/visits", {
      partnerId,
      localDate: nextDay,
      startTime: "12:00",
      endTime: "14:00",
      deadlineLocalDate: addDays(nextDay, -1),
      deadlineTime: "12:00",
      service: svc,
      publicArrival: "Park by the clubhouse.",
      idempotencyKey: `e2e-next-${uuid().slice(0, 12)}`,
    });
    ok(v2.status === 201, `D  a new visit is proposed (${v2.status})`);
    await openList(p);
    ok(
      (await card(p, "Maple Court Apartments").count()) === 0,
      "D  proposing a visit suppresses the partner opportunity",
    );
    ok(D.errors.length === 0, `D  no page errors ${D.errors.join("|")}`);
    await D.ctx.close();
  }

  /* ============================================================================ E. outreach restriction */
  const gusId = await addCustomer(ctx, "Gus Fictional", "(770) 555-0107", "Toyota Tacoma");
  await completeJob(ctx, gusId, 100, "Full detail", 200);
  {
    const E = await owner();
    const p = E.page;
    await openList(p);
    await card(p, "Gus Fictional").waitFor();
    await card(p, "Gus Fictional")
      .getByRole("link", { name: /View customer/ })
      .click();
    await sheet(p).waitFor();
    await p.getByText("More options").click();
    await p.getByRole("button", { name: "Do not suggest promotional contact" }).click();
    await p.getByTestId("action-restrict").waitFor();
    await axeRun(p, "E restriction sheet (390)");
    await shot(p, "E-restrict-sheet-390");
    await p
      .getByTestId("action-restrict")
      .getByRole("button", { name: "Do not suggest promotional contact" })
      .click();
    const out = p.getByTestId("opportunity-outcome");
    await out.waitFor();
    ok(
      /no longer be suggested\. Their record and history are unchanged/.test(await out.innerText()),
      "E  confirmation says the record and history are unchanged",
    );
    ok((await card(p, "Gus Fictional").count()) === 0, "E  Gus leaves Customer opportunities");
    await p.reload();
    await openList(p);
    ok(
      (await card(p, "Gus Fictional").count()) === 0,
      "E  the restriction persists across refresh",
    );
    const r = await api(E.ctx, "GET", `/api/owner/opportunities/restriction?inquiryId=${gusId}`);
    ok(r.json.restricted === true, "E  stored by the Worker");

    // A new qualifying event for the same person does not bring them back.
    const gus2 = await addCustomer(E.ctx, "Gus Fictional", "(770) 555-0107", "Toyota Tacoma");
    await completeJob(E.ctx, gus2, 95, "Interior refresh", 150);
    await p.reload();
    await openList(p);
    ok(
      (await card(p, "Gus Fictional").count()) === 0,
      "E  a new completed job for the same person still does not suggest them",
    );

    // The record and the schedule stay fully usable.
    const day = addDays(await gaToday(), 2);
    const appt = await api(E.ctx, "POST", "/api/owner/appointments", {
      inquiryId: gusId,
      localDate: day,
      startTime: "13:00",
      endTime: "14:00",
      service: "Full detail",
      vehicle: "Toyota Tacoma",
      idempotencyKey: `e2e-gus-${uuid().slice(0, 12)}`,
    });
    ok(
      appt.status === 201,
      `E  an appointment can still be arranged for the restricted customer (${appt.status})`,
    );
    await p.goto(`/manager/inquiry/?id=${gusId}`);
    await p.getByRole("heading", { level: 1, name: /Gus Fictional/ }).waitFor({ timeout: 15000 });
    ok(true, "E  the customer record still opens with its history");
    await p.getByTestId("admin-details").locator("> summary").click();
    const promo = p.getByTestId("promo-contact");
    await promo.waitFor();
    ok(
      /not suggested in Customer opportunities/i.test(await promo.innerText()),
      "E  the record shows the setting plainly",
    );
    // Turning it off again (on the record) brings the customer back.
    await promo.getByRole("button", { name: "Allow suggestions again" }).click();
    await p.waitForTimeout(600);
    await openList(p);
    ok(
      (await card(p, "Gus Fictional").count()) === 1,
      "E  allowing suggestions again returns the customer",
    );
    ok(E.errors.length === 0, `E  no page errors ${E.errors.join("|")}`);
    await E.ctx.close();
  }

  /* ============================================================================ settings (owner) */
  {
    const S = await owner();
    const p = S.page;
    await openList(p, "?panel=settings");
    await p.getByTestId("opportunity-settings").waitFor();
    await axeRun(p, "settings (390)");
    await shot(p, "settings-390");
    await p.getByLabel(/Returning customers: days since/).selectOption("180");
    await p.getByText("Saved").waitFor();
    await p.reload();
    await p.getByTestId("opportunity-settings").waitFor();
    await p.waitForTimeout(500);
    ok(
      (await p.getByLabel(/Returning customers: days since/).inputValue()) === "180",
      "settings persist across reload",
    );
    const l = await opps(S.ctx);
    ok(
      !l.cards.some(
        (c) =>
          c.primary.category === "returning" || c.secondary.some((r) => r.category === "returning"),
      ),
      "a longer returning window removes every returning reason (setting is applied; other reasons remain)",
    );
    await p.getByRole("button", { name: "Restore defaults" }).click();
    await p.getByText("Saved").waitFor();
    ok(S.errors.length === 0, `settings: no page errors ${S.errors.join("|")}`);
    await S.ctx.close();
  }

  /* ============================================================================ G. mobile owner */
  {
    const list = await opps(ctx);
    ok(list.cards.length >= 2, `G  seeded list has several cards (${list.cards.length})`);
    const sizes = [
      [320, 640],
      [360, 740],
      [390, 844],
      [430, 932],
      [768, 1024],
      [1440, 900],
      [390, 420], // short viewport (keyboard-open phone)
    ];
    for (const [w, h] of sizes) {
      const G = await owner(w, h);
      const p = G.page;
      await openList(p);
      await card(p, "Cy Fictional").waitFor();
      ok(await noOverflow(p), `G  ${w}x${h}: no horizontal overflow (list)`);
      if (w === 320 || w === 1440) await axeRun(p, `G list (${w})`);
      // Every action is reachable above the bottom bar once scrolled to the end.
      await p.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
      await p.waitForTimeout(150);
      const covered = await p.evaluate(() => {
        const nav = document.querySelector('nav[aria-label="Business Manager"]');
        const navTop =
          nav && getComputedStyle(nav).display !== "none"
            ? nav.getBoundingClientRect().top
            : Infinity;
        const targets = [
          ...document.querySelectorAll(
            "main a[href], main button, main select, main input, main summary",
          ),
        ];
        const bad = [];
        for (const el of targets) {
          const r = el.getBoundingClientRect();
          if (r.width === 0 || r.height === 0) continue;
          const last = el === targets.filter((t) => t.getBoundingClientRect().height > 0).at(-1);
          if (last && r.bottom > navTop) bad.push(el.textContent.trim().slice(0, 30));
        }
        // the final control must be fully visible above the bar
        return bad;
      });
      ok(
        covered.length === 0,
        `G  ${w}x${h}: the last action is not covered by the bottom bar ${covered.join(",")}`,
      );
      // Tap targets of the card controls are at least 44px high.
      const small = await p.evaluate(() =>
        [
          ...document.querySelectorAll(
            '[data-testid="opportunity-card"] a, [data-testid="opportunity-card"] button',
          ),
        ]
          .filter(
            (e) => e.getBoundingClientRect().height > 0 && e.getBoundingClientRect().height < 40,
          )
          .map((e) => (e.textContent || e.getAttribute("aria-label") || "").trim().slice(0, 24)),
      );
      ok(
        small.length === 0,
        `G  ${w}x${h}: card controls are at least 40px high ${small.join(",")}`,
      );
      // The sheet's own buttons are reachable (nothing covers them) at this size.
      await p.evaluate(() => window.scrollTo(0, 0));
      await card(p, "Cy Fictional")
        .getByRole("link", { name: /View customer/ })
        .click();
      await sheet(p).waitFor();
      ok(await noOverflow(p), `G  ${w}x${h}: no horizontal overflow (detail sheet open)`);
      const btnBox = await p
        .getByRole("button", { name: "Mark as reached out" })
        .last()
        .scrollIntoViewIfNeeded()
        .then(async () =>
          p.evaluate(() => {
            const el = [...document.querySelectorAll('[data-testid="sheet"] button')].find((b) =>
              /Mark as reached out/.test(b.textContent),
            );
            const r = el.getBoundingClientRect();
            const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
            return { visible: r.bottom <= innerHeight + 1 && r.top >= 0, hit: el.contains(hit) };
          }),
        );
      ok(btnBox.visible && btnBox.hit, `G  ${w}x${h}: sheet action is visible and not covered`);
      if (w === 320 || w === 1440) await axeRun(p, `G detail (${w})`);
      if (w === 390 && h === 844) await shot(p, "G-detail-390");
      await p.keyboard.press("Escape");
      await sheet(p).waitFor({ state: "detached" });
      // Confirm sheet at this size.
      await pickMenu(p, "Cy Fictional", "Remind me later");
      await p.getByTestId("action-snooze").waitFor();
      ok(await noOverflow(p), `G  ${w}x${h}: no horizontal overflow (snooze sheet)`);
      const cb = await p.evaluate(() => {
        const el = [...document.querySelectorAll('[data-testid="action-snooze"] button')].find(
          (b) => /^Remind me later$/.test(b.textContent.trim()),
        );
        el.scrollIntoView({ block: "nearest" });
        const r = el.getBoundingClientRect();
        const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
        return r.bottom <= innerHeight + 1 && el.contains(hit);
      });
      ok(cb, `G  ${w}x${h}: snooze confirm button reachable`);
      await p.keyboard.press("Escape");
      ok(G.errors.length === 0, `G  ${w}x${h}: no page errors ${G.errors.join("|")}`);
      await G.ctx.close();
    }

    // Keyboard only (390x844): open a menu, choose, Tab stays inside the sheet, Escape closes and focus returns somewhere useful.
    const K = await owner(390, 844);
    const p = K.page;
    await openList(p);
    await card(p, "Cy Fictional").waitFor();
    const trigger = p.getByRole("button", { name: "More actions for Cy Fictional" });
    await trigger.focus();
    await p.keyboard.press("Enter");
    await p.getByRole("menu").waitFor();
    await p.waitForTimeout(150);
    for (let i = 0; i < 6; i++) {
      if (await p.evaluate(() => /Remind me later/.test(document.activeElement?.textContent ?? "")))
        break;
      await p.keyboard.press("ArrowDown");
      await p.waitForTimeout(80);
    }
    ok(
      await p.evaluate(() => /Remind me later/.test(document.activeElement?.textContent ?? "")),
      "G  keyboard: arrow keys reach the menu items",
    );
    await p.keyboard.press("Enter");
    await p.getByTestId("action-snooze").waitFor();
    for (let i = 0; i < 12; i++) await p.keyboard.press("Tab");
    ok(
      await p.evaluate(() => !!document.activeElement?.closest('[data-testid="sheet"]')),
      "G  keyboard: Tab stays inside the open sheet",
    );
    await p.keyboard.press("Escape");
    await sheet(p).waitFor({ state: "detached" });
    await p
      .waitForFunction(
        () => document.activeElement && document.activeElement !== document.body,
        null,
        { timeout: 2000 },
      )
      .catch(() => {});
    const back = await p.evaluate(() => document.activeElement?.getAttribute("aria-label") ?? "");
    ok(
      back === "More actions for Cy Fictional",
      `G  keyboard: closing the sheet returns focus to the card's menu button (${back || "page"})`,
    );
    await card(p, "Cy Fictional")
      .getByRole("link", { name: /View customer/ })
      .focus();
    await p.keyboard.press("Enter");
    await sheet(p).waitFor();
    await p.keyboard.press("Escape");
    await sheet(p).waitFor({ state: "detached" });
    await p
      .waitForFunction(
        () => document.activeElement && document.activeElement !== document.body,
        null,
        { timeout: 2000 },
      )
      .catch(() => {});
    await p.waitForTimeout(300);
    const backView = await p.evaluate(
      () =>
        `${document.activeElement?.textContent?.trim().slice(0, 40) ?? ""}|${document.activeElement?.getAttribute("data-return") ?? document.activeElement?.tagName}`,
    );
    ok(
      /^View customer/.test(backView) && /view-/.test(backView),
      `G  keyboard: closing the detail returns focus to View customer (${backView})`,
    );
    // A completed action leaves no card to return to: the confirmation takes focus.
    await trigger.focus();
    await p.keyboard.press("Enter");
    await p.getByRole("menu").waitFor();
    await p.waitForTimeout(150);
    for (let i = 0; i < 6; i++) {
      if (await p.evaluate(() => /Dismiss/.test(document.activeElement?.textContent ?? ""))) break;
      await p.keyboard.press("ArrowDown");
      await p.waitForTimeout(80);
    }
    await p.keyboard.press("Enter");
    await p.getByTestId("action-dismiss").waitFor();
    await p.getByTestId("action-dismiss").getByRole("button", { name: "Dismiss" }).focus();
    await p.keyboard.press("Enter");
    await p.getByTestId("opportunity-outcome").waitFor();
    await p.waitForTimeout(300);
    ok(
      await p.evaluate(
        () => document.activeElement?.getAttribute("data-testid") === "opportunity-outcome",
      ),
      "G  keyboard: after an action the confirmation message has focus",
    );
    ok(K.errors.length === 0, `G  keyboard: no page errors ${K.errors.join("|")}`);
    await K.ctx.close();
  }

  await browser.close();
  console.log(failures === 0 ? "\nALL PASS" : `\n${failures} FAILED`);
  process.exit(failures === 0 ? 0 : 1);
})().catch(async (e) => {
  console.error("FAIL  script error:", e);
  try {
    await browser?.close();
  } catch {
    /* ignore */
  }
  process.exit(1);
});
