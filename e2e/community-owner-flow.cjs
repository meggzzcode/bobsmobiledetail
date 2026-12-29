/* The sixteen community scenarios (directive section 47), end to end through the REAL Worker handler
 * (e2e/local-server.ts: in-memory D1 shim, mocked Turnstile, test clock) on a LIVE build:
 *   VITE_DEMO_MODE=false VITE_SITE_URL=https://www.bobsmobiledetail.example \
 *     VITE_TURNSTILE_SITE_KEY=1x00000000000000000000AA npm run build:static
 *   PORT=5602 E2E_ROOT=<build>/.output/public node_modules/.bin/jiti e2e/local-server.ts
 *   node e2e/community-owner-flow.cjs http://localhost:5602 [videoDir] [shotDir]
 * Partnership -> proposed visit -> link/promo -> direct open of community and visit pages -> provisional
 * requests -> simultaneous conflict -> confirm -> direct booking -> decline -> expire -> hold released ->
 * cancel -> complete -> attribution -> private-detail alternative. The resident-visible status is recorded at
 * every transition. Owner UI is used for every owner decision of the main visit; extra visits are created through
 * the owner API only to save typing. Exit code 1 on any FAIL. Nothing leaves the machine. */
const { chromium, devices } = require("playwright");
const fs = require("fs");
const base = process.argv[2] ?? "http://localhost:5602";
const videoDir = process.argv[3];
const shotDir = process.argv[4];
let failures = 0;
const ok = (c, m) => {
  console.log(`${c ? "PASS" : "FAIL"}  ${m}`);
  if (!c) failures++;
};
const TURNSTILE = {
  contentType: "text/javascript",
  body: "let cb;window.turnstile={render(el,o){cb=o.callback;setTimeout(()=>cb('XXXX.DUMMY.TOKEN.XXXX'),30);return 'w1'},reset(){setTimeout(()=>cb('XXXX.DUMMY.TOKEN.XXXX'),30)},remove(){}}",
};
const fmt = new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York" });
const plusDays = (n) => fmt.format(new Date(Date.now() + n * 86400000));
const trail = [];
const record = (who, step, text) => {
  const line = `${step} | ${who} sees: ${text.replace(/\s+/g, " ").slice(0, 150)}`;
  trail.push(line);
  console.log(`   STATUS ${line}`);
};

(async () => {
  const browser = await chromium.launch();
  const phone = { ...devices["iPhone 13"], viewport: { width: 390, height: 844 }, baseURL: base };
  const rec = videoDir ? { recordVideo: { dir: videoDir, size: { width: 390, height: 844 } } } : {};
  const octx = await browser.newContext({ ...phone, ...rec });
  const m = await octx.newPage();
  const errors = [];
  m.on("pageerror", (e) => errors.push(`${m.url()} ${e.message.slice(0, 80)}`));
  const shot = async (p, name, vw = 390) => {
    if (!shotDir) return;
    fs.mkdirSync(shotDir, { recursive: true });
    await p.screenshot({ path: `${shotDir}/${name}-${vw}.png`, fullPage: true });
  };
  const api = (method, path, body) =>
    m.evaluate(
      async ([method, path, body]) => {
        const r = await fetch(path, {
          method,
          headers: { "content-type": "application/json", "x-requested-with": "manager" },
          ...(body ? { body: JSON.stringify(body) } : {}),
        });
        return { status: r.status, json: await r.json().catch(() => null) };
      },
      [method, path, body],
    );
  let advanced = 0;
  const advanceTo = async (iso) => {
    const now = await (await fetch(`${base}/__e2e/advance?minutes=0`)).json();
    const mins = Math.ceil((new Date(iso).getTime() - new Date(now.now).getTime()) / 60000);
    if (mins > 0) {
      advanced += mins;
      await fetch(`${base}/__e2e/advance?minutes=${mins}`);
    }
  };
  async function resident(name, phoneNo, path, opts = {}) {
    const c = await browser.newContext({ ...phone, ...rec });
    const p = await c.newPage();
    await p.route("**/turnstile/v0/api.js*", (r) => r.fulfill(TURNSTILE));
    await p.goto(path);
    await p.getByTestId("visit-lead").waitFor();
    await p.locator(`label[for="slot-${opts.slot ?? 0}"]`).click();
    await p.getByLabel(/Your name/).fill(name);
    await p.getByLabel(/Mobile phone/).fill(phoneNo);
    await p.getByLabel(/Vehicle make and model/).fill("Fictional Sedan");
    if (await p.getByRole("checkbox").count()) await p.getByRole("checkbox").check();
    await p.waitForTimeout(400);
    return { c, p };
  }
  const statusLink = (p) => p.locator('a[href*="/community/status/"]').first().getAttribute("href");
  async function residentStatus(href, step, who) {
    const c = await browser.newContext({ ...phone });
    const p = await c.newPage();
    await p.goto(href);
    await p.locator("main h1").first().waitFor();
    await p.waitForTimeout(600);
    const h = await p.locator("main h1").first().innerText();
    const sub = await p.locator("main").innerText();
    record(who, step, `${h} :: ${(sub.match(/Status\s*\n?\s*(\w[\w ]*)/) || [, ""])[1]}`);
    return { c, p, h, text: sub };
  }

  // ---------------------------------------------------------------- 1. partnership
  await m.goto("/manager/growth/");
  await m.getByRole("heading", { level: 1 }).first().waitFor();
  if ((await m.getByRole("heading", { level: 1, name: "Reviews and referrals" }).count()) > 0) {
    console.log(
      "SKIP  partner and community tools are hidden (SHOW_GROWTH in src/config/manager.ts)",
    );
    await browser.close();
    return;
  }
  await m
    .locator('[data-testid="growth-show-tools"], [data-testid="growth-find"]')
    .first()
    .waitFor();
  if (await m.getByTestId("growth-show-tools").count())
    await m.getByTestId("growth-show-tools").click();
  await m.getByTestId("growth-find").click();
  await m.getByRole("button", { name: "Add partner", exact: true }).click();
  await m.getByLabel("Organization name").fill("Fictional Oaks Apartments");
  await m.getByRole("button", { name: "Add to My partnerships" }).click();
  await m.getByRole("link", { name: "Open Fictional Oaks Apartments" }).click();
  await m.getByRole("heading", { level: 1, name: "Fictional Oaks Apartments" }).waitFor();
  const partnerUrl = m.url().replace(base, "");
  const partnerId = new URL(m.url()).searchParams.get("id");
  await m.getByText("Use community visits with this partner").click();
  await m.getByRole("button", { name: "Turn on community visits" }).click();
  await m.getByRole("heading", { level: 2, name: "Community visits" }).waitFor();
  ok(true, "1 partnership saved and community visits turned on");
  const settings = (await api("GET", `/api/owner/partners/${partnerId}/community`)).json.settings;
  const cid = settings.communityId;

  // ---------------------------------------------------------------- 2. proposed visit (owner form)
  const D1 = plusDays(4);
  await m.getByRole("link", { name: "Arrange a visit" }).first().click();
  await m.getByRole("heading", { level: 1, name: "Arrange a visit" }).waitFor();
  await m.getByLabel("Date", { exact: true }).fill(D1);
  await m.getByLabel("Start", { exact: true }).fill("12:00");
  await m.getByLabel("End", { exact: true }).fill("15:00");
  await m.getByLabel("Service", { exact: true }).fill("Express Interior Refresh (sample)");
  await m.getByLabel("Price per vehicle ($)").fill("65");
  await m.getByLabel("Appointment length (minutes)").fill("45");
  await m.getByLabel("Deadline date").fill(plusDays(3));
  await m.getByLabel("Deadline time").fill("12:00");
  await m.getByTestId("visit-review").waitFor();
  await m.waitForTimeout(800);
  await m.getByRole("button", { name: "Publish proposed visit" }).click();
  await m.waitForURL(/\/manager\/visit\/?\?id=/);
  await m.getByTestId("visit-status").waitFor();
  ok(
    /Proposed/.test(await m.getByTestId("visit-status").innerText()),
    "2 visit published as PROPOSED",
  );
  const ownerVisitUrl = m.url().replace(base, "");
  const visit1Id = new URL(m.url()).searchParams.get("id");
  // Extra visits through the owner API (same endpoints the form posts to)
  const svc = {
    name: "Express Interior Refresh (sample)",
    description: "Vacuum, wipe-down, windows (sample).",
    suitability: "Cars and small SUVs.",
    priceCents: 6500,
    durationMin: 45,
    bufferMin: 15,
    setupMin: 0,
    packMin: 0,
  };
  const mk = async (days, dlDays, dlTime = "12:00") =>
    (
      await api("POST", "/api/owner/visits", {
        partnerId,
        localDate: plusDays(days),
        startTime: "12:00",
        endTime: "14:00",
        deadlineLocalDate: plusDays(dlDays),
        deadlineTime: dlTime,
        service: svc,
        publicArrival: "Park by the clubhouse (sample).",
        idempotencyKey: `e2e-${days}-${Math.random().toString(36).slice(2, 10)}`,
      })
    ).json.visit;
  const vExpire = await mk(2, 1, "12:00");
  ok(vExpire?.status === "proposed", "extra proposed visits created (expiry, decline, cancel)");
  const vDecline = await mk(6, 5);
  const vCancel = await mk(8, 7);

  // ---------------------------------------------------------------- 3. link + promo
  await m.goto("/manager/growth/?section=promote");
  // Community materials are made for the partnership the owner picks (nothing is guessed when several exist).
  await m
    .getByLabel("Community materials for which partnership?")
    .selectOption({ label: "Fictional Oaks Apartments" });
  await m.getByRole("button", { name: /Share an upcoming community visit/ }).click();
  const which = m.getByTestId("promote-visit").getByLabel("Which visit?");
  const dayLabel = new Intl.DateTimeFormat("en-US", {
    timeZone: "UTC",
    weekday: "long",
    month: "long",
    day: "numeric",
  }).format(new Date(`${D1}T12:00:00Z`));
  await which.selectOption({ label: `Fictional Oaks Apartments · ${dayLabel} (proposed)` });
  const link = await m.getByTestId("promote-visit").getByLabel("Link").inputValue();
  ok(
    !!link && /^https:\/\/[^/]+\/community\/[^/]+\/visit\/[^/]+\/$/.test(link),
    `3 visit link for the SELECTED partnership and date: ${link}`,
  );
  const visitPath = new URL(link).pathname;
  const publicVisitId = visitPath.split("/").filter(Boolean).pop();
  await m.getByRole("button", { name: /Create a flyer/ }).click();
  const flyerSrc = decodeURIComponent(
    (await m.getByTestId("promote-flyer").locator("img").first().getAttribute("src")).split(",")[1],
  );
  ok(
    flyerSrc.includes("Request a time") &&
      flyerSrc.includes("Decision by") &&
      flyerSrc.includes("$65 per vehicle") &&
      flyerSrc.includes(cid),
    "3 flyer states the offer, price, how to book and the selected community's address",
  );
  await shot(m, "promote-flyer");

  // ---------------------------------------------------------------- 4-5. direct opens
  const pc = await browser.newContext({ ...phone });
  const pp = await pc.newPage();
  await pp.goto(`/community/${cid}/`);
  await pp.getByRole("heading", { level: 1, name: "Fictional Oaks Apartments" }).waitFor();
  const ptext = await pp.locator("main").innerText();
  ok(
    /Convenient mobile detailing, right here in your community\. Choose an upcoming visit and select a time that works for you\./.test(
      ptext,
    ),
    "4 community page opens directly with natural wording",
  );
  ok(
    !/dates he proposes|Confirmed by/.test(ptext) && /Decision by/.test(ptext),
    "4 no mechanistic wording; proposed visits show Decision by",
  );
  ok(
    (await pp.getByRole("link", { name: /Request a time/ }).count()) >= 1,
    "4 proposed visits offer 'Request a time'",
  );
  await shot(pp, "resident-community-proposed");
  await pp.goto(visitPath);
  await pp.getByTestId("visit-lead").waitFor();
  const vt = await pp.locator("main").innerText();
  ok(
    /Proposed/.test(vt) && /provisional/.test(vt) && /Decision by/.test(vt),
    "5 visit link opens directly: Proposed, provisional, Decision by",
  );
  ok(
    /\$65 per vehicle/.test(vt) && /About 45 min/.test(vt) && /Express Interior Refresh/.test(vt),
    "5 real service, price, duration and suitability shown",
  );
  ok(
    !/travel|extra|add-on|deposit|street/i.test(await pp.locator("form").innerText()),
    "5 no travel pricing, extras, deposit or address fields",
  );
  await shot(pp, "resident-visit-proposed");
  await pc.close();

  // ---------------------------------------------------------------- 6-7. provisional requests, conflict
  const [r1, r2] = await Promise.all([
    resident("Fictional Resident One", "(770) 555-0101", visitPath),
    resident("Fictional Resident Two", "(770) 555-0102", visitPath),
  ]);
  await Promise.all([
    r1.p.getByRole("button", { name: "Request this time" }).click(),
    r2.p.getByRole("button", { name: "Request this time" }).click(),
  ]);
  await Promise.all([r1.p.waitForTimeout(2500), r2.p.waitForTimeout(2500)]);
  const won = [
    await r1.p.getByTestId("request-result").count(),
    await r2.p.getByTestId("request-result").count(),
  ].map((n) => n > 0);
  ok(won.filter(Boolean).length === 1, `7 exactly one of two simultaneous requests wins (${won})`);
  const winner = won[0] ? r1 : r2;
  const loser = won[0] ? r2 : r1;
  ok(
    (await loser.p.locator('[role="alert"]').allInnerTexts()).some((t) =>
      /just been taken/i.test(t),
    ),
    "7 the other resident is told the time was just taken",
  );
  const wText = await winner.p.getByTestId("request-result").innerText();
  ok(
    /not confirmed yet/i.test(wText) &&
      /not a confirmed appointment/i.test(wText) &&
      /decision by/i.test(wText),
    "6 winner sees a provisional request with Decision by",
  );
  ok(
    /Save this link to check whether your appointment is confirmed\. Keep it private/.test(wText),
    "6 private link guidance wording",
  );
  ok(
    (await winner.p.getByRole("button", { name: "Copy private link" }).count()) === 1 &&
      (await winner.p.getByRole("link", { name: "Open status page" }).count()) === 1,
    "6 Copy private link and Open status page retained",
  );
  await shot(winner.p, "resident-request-received");
  const winnerHref = await statusLink(winner.p);
  ok(
    /\/community\/status\/#[A-Za-z0-9_-]{8,}$/.test(winnerHref ?? ""),
    "6 status link keeps the token in the fragment only",
  );
  // the loser picks another time on the same page (typed details kept)
  await loser.p.locator('label[for="slot-1"]').click();
  await loser.p.getByRole("button", { name: "Request this time" }).click();
  await loser.p.getByTestId("request-result").waitFor();
  const loserHref = await statusLink(loser.p);
  record(
    "resident A",
    "request (proposed visit)",
    (await residentStatus(winnerHref, "request", "resident A")).h,
  );
  record(
    "resident B",
    "request (second time)",
    (await residentStatus(loserHref, "request", "resident B")).h,
  );

  // ---------------------------------------------------------------- 8. status page opened directly
  const s8 = await residentStatus(winnerHref, "direct status open", "resident A");
  ok(
    /Your request is received/.test(s8.h) &&
      /Not confirmed yet/.test(s8.text) &&
      /Decision by/.test(s8.text),
    "8 private status page opens directly (token-in-fragment) and shows Not confirmed yet",
  );
  ok(
    /Save this link to check whether your appointment is confirmed/.test(s8.text),
    "8 status page carries the concise saving guidance",
  );
  await shot(s8.p, "resident-status-provisional");
  // refresh keeps working (token kept for this tab only); other tabs, bad and missing tokens get the generic page
  await s8.p.reload();
  await s8.p.waitForTimeout(800);
  ok(
    /Your request is received/.test(await s8.p.locator("main h1").first().innerText()),
    "8 REFRESH of the status page still shows the appointment",
  );
  ok(
    /^#[A-Za-z0-9_-]{8,}$/.test(await s8.p.evaluate(() => location.hash)),
    "8 the token stays in the address bar after a refresh (the address is the saved link)",
  );
  const generic = async (href, label, re = /couldn't find that appointment/i) => {
    const c = await browser.newContext({ ...phone });
    const p = await c.newPage();
    await p.goto(href);
    await p.waitForTimeout(900);
    ok(re.test(await p.locator("main h1").first().innerText()), label);
    await c.close();
  };
  const NOLINK = /Open your private status link/i;
  await generic("/community/status/", "8 missing token: guidance, not a blame message", NOLINK);
  await generic("/community/status/#AAAAAAAAAAAAAAAAAAAA", "8 invalid token: generic message");
  await generic("/community/status/#bad", "8 malformed token: generic message");
  await generic(
    "/community/status/",
    "8 a second tab/browser with no link: guidance (never another resident's appointment)",
    NOLINK,
  );

  // ---------------------------------------------------------------- 9. owner confirms
  await m.goto(ownerVisitUrl);
  await m.getByTestId("visit-status").waitFor();
  ok(
    (await m.getByTestId("slot").allInnerTexts()).filter((s) => /Fictional Resident/.test(s))
      .length === 2,
    "9 owner sees exactly the two requests",
  );
  await m.getByRole("button", { name: "Confirm visit" }).first().click();
  const panel = m.getByRole("group", { name: "Confirm this visit?" });
  await panel.waitFor();
  await panel.getByRole("button", { name: "Confirm visit" }).click();
  await m.waitForFunction(() =>
    /Confirmed/.test(document.querySelector('[data-testid="visit-status"]')?.textContent ?? ""),
  );
  const a1 = await residentStatus(winnerHref, "after confirm", "resident A");
  const b1 = await residentStatus(loserHref, "after confirm", "resident B");
  ok(
    /Your appointment is confirmed/.test(a1.h) && /Your appointment is confirmed/.test(b1.h),
    "9 both valid requests became confirmed together",
  );
  await shot(a1.p, "resident-status-confirmed");

  // ---------------------------------------------------------------- 10. direct booking on a confirmed visit
  const pcc = await browser.newContext({ ...phone });
  const pcp = await pcc.newPage();
  await pcp.goto(`/community/${cid}/`);
  await pcp
    .getByRole("link", { name: /Book a time/ })
    .first()
    .waitFor();
  ok(
    (await pcp.locator("main").innerText()).match(/Confirmed:[\s\S]*going ahead/),
    "10 confirmed visit on the community page says it is going ahead with 'Book a time'",
  );
  await shot(pcp, "resident-community-confirmed");
  await pcc.close();
  const r3 = await resident("Fictional Resident Three", "(770) 555-0103", visitPath, { slot: 2 });
  ok(
    (await r3.p.getByRole("button", { name: "Book this time" }).count()) === 1 &&
      (await r3.p.getByRole("button", { name: "Request this time" }).count()) === 0,
    "10 confirmed visit button is 'Book this time'",
  );
  await shot(r3.p, "resident-visit-confirmed");
  await r3.p.getByRole("button", { name: "Book this time" }).click();
  await r3.p.getByTestId("request-result").waitFor();
  const r3t = await r3.p.getByTestId("request-result").innerText();
  ok(
    /Your appointment is confirmed/.test(r3t) && !/provisional|Decision by/i.test(r3t),
    "10 direct booking is acknowledged as CONFIRMED",
  );
  const r3href = await statusLink(r3.p);
  record(
    "resident C",
    "direct booking",
    (await residentStatus(r3href, "direct booking", "resident C")).h,
  );

  // ---------------------------------------------------------------- 11. decline a proposed visit
  const vdPath = `/community/${cid}/visit/${vDecline.publicId}/`;
  const r4 = await resident("Fictional Resident Four", "(770) 555-0104", vdPath);
  await r4.p.getByRole("button", { name: "Request this time" }).click();
  await r4.p.getByTestId("request-result").waitFor();
  const r4href = await statusLink(r4.p);
  await m.goto(`/manager/visit/?id=${vDecline.id}`);
  await m.getByTestId("visit-status").waitFor();
  await m.getByRole("button", { name: "Close without confirming" }).click();
  await m
    .getByRole("group", { name: "Close without confirming?" })
    .getByRole("button", { name: "Close visit" })
    .click();
  await m.waitForFunction(() =>
    /Closed|not going ahead|Declined/i.test(
      document.querySelector('[data-testid="visit-status"]')?.textContent ?? "",
    ),
  );
  const d4 = await residentStatus(r4href, "after decline", "resident D");
  ok(
    /not going ahead/i.test(d4.h) &&
      !/Book|Request a time/.test(d4.text.replace(/Request an individual/i, "")),
    "11 declined visit: resident sees 'not going ahead'",
  );
  await shot(d4.p, "resident-status-declined");
  const closedPage = await browser.newPage({ ...phone });
  await closedPage.goto(vdPath);
  await closedPage.getByTestId(/visit-(closed|expired)/).waitFor();
  ok(
    (await closedPage.locator("form").count()) === 0 &&
      (await closedPage.getByRole("link", { name: "Check the community page" }).count()) === 1 &&
      (await closedPage.getByRole("link", { name: "Request a private detail" }).count()) >= 1,
    "11 closed visit: no booking action, links to the community page and a private quote",
  );
  await shot(closedPage, "resident-visit-closed");
  await closedPage.close();

  // ---------------------------------------------------------------- 12. expiry and hold release
  const r5 = await resident(
    "Fictional Resident Five",
    "(770) 555-0105",
    `/community/${cid}/visit/${vExpire.publicId}/`,
  );
  await r5.p.getByRole("button", { name: "Request this time" }).click();
  await r5.p.getByTestId("request-result").waitFor();
  const r5href = await statusLink(r5.p);
  const held = await api("POST", "/api/owner/appointments", {
    newCustomer: { name: "Fictional Private", phone: "(770) 555-0199" },
    localDate: plusDays(2),
    startTime: "12:30",
    durationMin: 60,
    vehicle: "Fictional Truck",
    service: "Full detail",
    idempotencyKey: `e2e-held-${Date.now()}`,
  });
  ok(
    held.status === 409,
    "12 while proposed, the visit's window is held against a private booking",
  );
  await advanceTo(`${plusDays(1)}T18:00:00Z`); // after the 12:00 local deadline (17:00Z) of the expiry visit
  const e5 = await residentStatus(r5href, "after deadline", "resident E");
  ok(
    /not going ahead/i.test(e5.h),
    "12 unconfirmed visit closed at its deadline: resident sees 'not going ahead'",
  );
  const freed = await api("POST", "/api/owner/appointments", {
    newCustomer: { name: "Fictional Private", phone: "(770) 555-0199" },
    localDate: plusDays(2),
    startTime: "12:30",
    durationMin: 60,
    vehicle: "Fictional Truck",
    service: "Full detail",
    idempotencyKey: `e2e-freed-${Date.now()}`,
  });
  ok(freed.status === 201, "12 hold released: the same window can now take a private appointment");

  // ---------------------------------------------------------------- 13. cancel
  const r6 = await resident(
    "Fictional Resident Six",
    "(770) 555-0106",
    `/community/${cid}/visit/${vCancel.publicId}/`,
  );
  await r6.p.getByRole("button", { name: "Request this time" }).click();
  await r6.p.getByTestId("request-result").waitFor();
  const r6href = await statusLink(r6.p);
  await m.goto(`/manager/visit/?id=${vCancel.id}`);
  await m.getByTestId("visit-status").waitFor();
  await m.getByRole("button", { name: "Confirm visit" }).first().click();
  await m
    .getByRole("group", { name: "Confirm this visit?" })
    .getByRole("button", { name: "Confirm visit" })
    .click();
  await m.waitForFunction(() =>
    /Confirmed/.test(document.querySelector('[data-testid="visit-status"]')?.textContent ?? ""),
  );
  record(
    "resident F",
    "after confirm (visit to be canceled)",
    (await residentStatus(r6href, "confirm", "resident F")).h,
  );
  await m.getByRole("button", { name: "Cancel this visit" }).click();
  await m
    .getByRole("group", { name: "Cancel this whole visit?" })
    .getByRole("button", { name: "Cancel visit" })
    .click();
  await m.waitForFunction(() =>
    /Canceled/i.test(document.querySelector('[data-testid="visit-status"]')?.textContent ?? ""),
  );
  const f6 = await residentStatus(r6href, "after cancel", "resident F");
  ok(
    /not going ahead|canceled/i.test(f6.h),
    "13 canceled visit: resident sees it is not going ahead / canceled",
  );
  ok(
    /This community visit has been canceled/.test(f6.text),
    "13 canceled wording differs from a never-confirmed visit",
  );

  // ---------------------------------------------------------------- 14-15. complete, attribute
  await m.clock.setFixedTime(new Date(`${D1}T20:00:00Z`));
  await m.goto(ownerVisitUrl);
  await m.getByTestId("visit-status").waitFor();
  const completeOne = async (idx, amount) => {
    await m.getByRole("button", { name: "Complete job" }).nth(idx).click();
    if (amount)
      await m
        .getByLabel(/Amount you were paid/)
        .last()
        .fill(amount);
    await m.getByRole("button", { name: "Save completed job" }).click();
    await m.waitForTimeout(900);
  };
  await completeOne(0, "65");
  await completeOne(0, "60");
  await completeOne(0, "");
  ok(
    (await m.locator("main").innerText()).match(/Completed/gi)?.length >= 3,
    "14 three community jobs completed (65, 60 and no amount recorded)",
  );
  const done = await residentStatus(winnerHref, "after completion", "resident A");
  ok(/completed/i.test(done.h), "14 resident status after completion: completed");
  await m.clock.setFixedTime(new Date());
  await m.goto(partnerUrl);
  await m.getByTestId("results").waitFor();
  const results = await m.getByTestId("results").innerText();
  ok(
    /Completed jobs\s*3/.test(results) && /\$125/.test(results),
    `15 attribution: 3 completed jobs, only actual amounts counted ($125; the unrecorded one is not zero or the price): ${results.replace(/\s+/g, " ")}`,
  );
  await shot(m, "owner-partnership-results");

  // ---------------------------------------------------------------- 16. private-detail alternative
  await advanceTo(`${plusDays(9)}T12:00:00Z`);
  const alt = await browser.newPage({ ...phone });
  await alt.goto(`/community/${cid}/`);
  const box = alt.getByTestId("community-inactive");
  await box.waitFor();
  ok(
    /next community detailing date will be posted here when available/.test(
      await box.innerText(),
    ) && (await alt.locator("form, input").count()) === 0,
    "16 no upcoming visit: private-detail alternative, no interest list or form",
  );
  ok(
    (
      await box.getByRole("link", { name: "Request a private detail" }).getAttribute("href")
    ).startsWith("/book"),
    "16 'Request a private detail' leads to the private quote",
  );
  await shot(alt, "resident-community-no-visit");
  await alt.close();

  console.log("\nRESIDENT-VISIBLE STATUS AT EACH TRANSITION");
  for (const l of trail) console.log("  " + l);
  ok(errors.length === 0, `no page errors ${errors.join("|")}`);
  const vids = [m.video(), winner.p.video()];
  for (const x of [r1, r2, r3, r4, r5, r6]) await x.c.close();
  await octx.close();
  if (videoDir) {
    try {
      fs.copyFileSync(
        await vids[0].path(),
        `${videoDir}/growth-partnership-to-confirmed-visit.webm`,
      );
      fs.copyFileSync(await vids[1].path(), `${videoDir}/resident-request-to-confirmed.webm`);
    } catch {
      /* recordings are optional */
    }
  }
  await browser.close();
  await fetch(`${base}/__e2e/advance?minutes=${-advanced}`); // leave the shared server clock as found
  console.log(failures ? `${failures} FAILED` : "all passed");
  process.exit(failures ? 1 : 0);
})();
