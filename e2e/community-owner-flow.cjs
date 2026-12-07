/* Owner community-visit workflow and resident concurrency against the REAL Worker handler
 * (e2e/local-server.ts: in-memory D1 shim, mocked Turnstile), on a LIVE build:
 *   VITE_DEMO_MODE=false VITE_SITE_URL=https://www.bobsmobiledetail.example \
 *     VITE_TURNSTILE_SITE_KEY=1x00000000000000000000AA npm run build:static
 *   PORT=5602 E2E_ROOT=<build>/.output/public node_modules/.bin/jiti e2e/local-server.ts
 *   node e2e/community-owner-flow.cjs http://localhost:5602 [videoDir]
 * Creates a fictional partnership, publishes a proposed visit, has TWO residents request the same
 * time simultaneously (exactly one must win), then the owner decides, confirms and completes the job.
 * Counts owner taps. Nothing leaves the machine. Exit code 1 on any FAIL. */
const { chromium, devices } = require("playwright");
const base = process.argv[2] ?? "http://localhost:5602";
const videoDir = process.argv[3];
let failures = 0;
const ok = (c, m) => {
  console.log(`${c ? "PASS" : "FAIL"}  ${m}`);
  if (!c) failures++;
};
const TURNSTILE = {
  contentType: "text/javascript",
  body: "let cb;window.turnstile={render(el,o){cb=o.callback;setTimeout(()=>cb('XXXX.DUMMY.TOKEN.XXXX'),30);return 'w1'},reset(){setTimeout(()=>cb('XXXX.DUMMY.TOKEN.XXXX'),30)},remove(){}}",
};
const georgia = (d) => new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York" }).format(d);

(async () => {
  const browser = await chromium.launch();
  const phone = { ...devices["iPhone 13"], viewport: { width: 390, height: 844 }, baseURL: base };
  const octx = await browser.newContext({
    ...phone,
    ...(videoDir ? { recordVideo: { dir: videoDir, size: { width: 390, height: 844 } } } : {}),
  });
  const m = await octx.newPage();
  let taps = 0;
  const tap = async (loc, label) => {
    taps++;
    await loc.click();
    return label;
  };
  const errors = [];
  m.on("pageerror", (e) => errors.push(`${m.url()} ${e.message.slice(0, 80)}`));

  const today = georgia(new Date());
  // 1. Create the partnership (Find new partners -> Add a potential partner)
  await m.goto("/manager/growth/");
  await tap(m.getByTestId("growth-find"));
  await m.getByRole("button", { name: "Add partner", exact: true }).click();
  await m.getByLabel("Organization name").fill("Fictional Oaks Apartments");
  await tap(m.getByRole("button", { name: "Add to My partnerships" }));
  await tap(m.getByRole("link", { name: "Open Fictional Oaks Apartments" }));
  await m.getByRole("heading", { level: 1, name: "Fictional Oaks Apartments" }).waitFor();
  ok(true, "partnership created and opened");
  // 2. Turn on community visits
  await tap(m.getByText("Use community visits with this partner"));
  await tap(m.getByRole("button", { name: "Turn on community visits" }));
  await m.getByRole("heading", { level: 2, name: "Community visits" }).waitFor();
  ok(true, "community page turned on");
  // 3. Arrange a visit
  await tap(m.getByRole("link", { name: "Arrange a visit" }).first());
  await m.getByRole("heading", { level: 1, name: "Arrange a visit" }).waitFor();
  await m.getByLabel("Date", { exact: true }).fill(today);
  await m.getByLabel("Start", { exact: true }).fill("18:00");
  await m.getByLabel("End", { exact: true }).fill("21:00");
  await m.getByLabel("Service", { exact: true }).fill("Express Interior Refresh (sample)");
  await m.getByLabel("Price per vehicle ($)").fill("65");
  await m.getByLabel("Appointment length (minutes)").fill("45");
  await m.getByLabel("Deadline date").fill(today);
  await m.getByLabel("Deadline time").fill("17:45");
  await m.getByTestId("visit-review").waitFor();
  await m.waitForTimeout(800);
  if (videoDir) await m.screenshot({ path: `${videoDir}/form.png`, fullPage: true });
  await tap(m.getByRole("button", { name: "Publish proposed visit" }));
  await m.waitForURL(/\/manager\/visit\/?\?id=/);
  await m.getByTestId("visit-status").waitFor();
  ok(
    /Proposed/.test(await m.getByTestId("visit-status").innerText()),
    "visit published as PROPOSED",
  );
  const ownerVisitUrl = m.url();

  // 4. The public link (the owner copies it from the visit page / Promote view)
  await m.goto("/manager/growth/?section=promote");
  // the partnership with a visit that can be promoted is preselected
  ok(
    (await m.getByLabel("For which partnership?").inputValue()) !== "",
    "Promote preselects the partnership that has a visit to share",
  );
  await m.getByRole("button", { name: /Share an upcoming community visit/ }).click();
  const link = await m.getByTestId("promote-visit").getByLabel("Link").inputValue();
  ok(
    /^https:\/\/www\.bobsmobiledetail\.example\/community\/[^/]+\/visit\/[^/]+\/$/.test(link),
    `published visit link: ${link}`,
  );
  const path = new URL(link).pathname;

  // 5. TWO residents request the SAME time at the same moment
  async function resident(name, phoneNo) {
    const c = await browser.newContext({
      ...phone,
      ...(videoDir ? { recordVideo: { dir: videoDir, size: { width: 390, height: 844 } } } : {}),
    });
    const p = await c.newPage();
    await p.route("**/turnstile/v0/api.js*", (r) => r.fulfill(TURNSTILE));
    await p.goto(path);
    await p.getByText("Request your preferred appointment time").waitFor();
    await p.locator('label[for="slot-0"]').click();
    await p.getByLabel(/Your name/).fill(name);
    await p.getByLabel(/Mobile phone/).fill(phoneNo);
    await p.getByLabel(/Vehicle make and model/).fill("Fictional Sedan");
    if (await p.getByRole("checkbox").count()) await p.getByRole("checkbox").check();
    await p.waitForTimeout(400);
    return { c, p };
  }
  const [r1, r2] = await Promise.all([
    resident("Fictional Resident One", "(770) 555-0101"),
    resident("Fictional Resident Two", "(770) 555-0102"),
  ]);
  await Promise.all([
    r1.p.getByRole("button", { name: "Request this time" }).click(),
    r2.p.getByRole("button", { name: "Request this time" }).click(),
  ]);
  await Promise.all([r1.p.waitForTimeout(2500), r2.p.waitForTimeout(2500)]);
  const t1 = await r1.p.locator("main").innerText();
  const t2 = await r2.p.locator("main").innerText();
  const won = [t1, t2].map((t) => /request is received|Requested/i.test(t));
  ok(won.filter(Boolean).length === 1, `exactly one of two simultaneous requests wins (${won})`);
  const loserPage = won[0] ? r2.p : r1.p;
  const alertText = await loserPage.locator('[role="alert"]').allInnerTexts();
  ok(
    alertText.some((t) => /just been taken/i.test(t)),
    `the other resident is told the time was just taken and can choose another: ${JSON.stringify(alertText).slice(0, 120)}`,
  );
  const winner = won[0] ? r1 : r2;
  ok(
    !/confirmed appointment/i.test(await winner.p.locator("main").innerText()) ||
      /not a confirmed/i.test(await winner.p.locator("main").innerText()),
    "the provisional request is never presented as confirmed",
  );
  const statusHref = await winner.p
    .locator('a[href*="/community/status/"]')
    .first()
    .getAttribute("href");
  ok(
    /\/community\/status\/#[A-Za-z0-9_-]{8,}$/.test(statusHref ?? "") &&
      !winner.p.url().includes("token"),
    "status link keeps the token in the fragment only",
  );

  // 6. Owner: review incoming requests, decide, confirm
  await m.goto(ownerVisitUrl.replace(base, ""));
  await m.getByTestId("visit-status").waitFor();
  const slots = await m.getByTestId("slot").allInnerTexts();
  ok(
    slots.filter((s) => /Fictional Resident/.test(s)).length === 1,
    "owner sees exactly one request for that time",
  );
  await tap(m.getByRole("button", { name: "Confirm visit" }).first());
  const panel = m.getByRole("group", { name: "Confirm this visit?" });
  await panel.waitFor();
  await tap(panel.getByRole("button", { name: "Confirm visit" }));
  await m.waitForFunction(() =>
    /Confirmed/.test(document.querySelector('[data-testid="visit-status"]')?.textContent ?? ""),
  );
  ok(true, "owner confirmed the visit with ONE customer");
  // 7. Resident status now confirmed
  await winner.p.goto(statusHref);
  await winner.p.waitForTimeout(1200);
  ok(
    /Confirmed/.test(await winner.p.locator("main").innerText()),
    "resident status page shows confirmed after the owner decision",
  );
  // 8. Complete the job
  await tap(m.getByRole("button", { name: "Complete job" }).first());
  await tap(m.getByRole("button", { name: /^(Save|Complete|Mark)/ }).last());
  await m.waitForTimeout(1200);
  ok(/completed/i.test(await m.locator("main").innerText()), "job completed");
  console.log(
    `OWNER TAPS (create partnership -> confirmed + completed, excluding typing): ${taps}`,
  );
  ok(errors.length === 0, `no page errors ${errors.join("|")}`);
  const vids = {
    owner: m.video(),
    winner: winner.p.video(),
  };
  await r1.c.close();
  await r2.c.close();
  await octx.close();
  if (videoDir) {
    const fs = require("fs");
    fs.copyFileSync(
      await vids.owner.path(),
      `${videoDir}/growth-partnership-to-confirmed-visit.webm`,
    );
    fs.copyFileSync(await vids.winner.path(), `${videoDir}/resident-request-to-confirmed.webm`);
  }
  await browser.close();
  console.log(failures ? `${failures} FAILED` : "all passed");
  process.exit(failures ? 1 : 0);
})();
