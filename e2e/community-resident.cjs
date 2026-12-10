/* Resident-side community behaviour, in a real browser against the REAL Worker handler
 * (e2e/local-server.ts: in-memory D1 shim, mocked Turnstile, test clock) on a LIVE build:
 *   VITE_DEMO_MODE=false VITE_SITE_URL=https://www.bobsmobiledetail.example \
 *     VITE_TURNSTILE_SITE_KEY=1x00000000000000000000AA npm run build:static
 *   PORT=4971 E2E_ROOT=<build>/.output/public node_modules/.bin/jiti e2e/local-server.ts
 *   node e2e/community-resident.cjs http://localhost:4971 [shotDir]
 * Covers: the private status link survives copying, bookmarking and reload in a FRESH browser context (token stays
 * in the URL fragment, never sent to the server in a URL or Referer, never in browser storage); confirmed vs
 * provisional acknowledgements; status refresh without a reload; a rate-limited read; focus after a failed submit
 * (and not under the sticky header at short heights); the last time taken while typing; a taken time can never be
 * claimed; the pre-JavaScript fallback; no horizontal overflow at 320. Fictional people only. Exit 1 on any FAIL. */
const { chromium } = require("playwright");
const fs = require("fs");
const base = process.argv[2] ?? "http://localhost:4971";
const shotDir = process.argv[3];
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
let ipN = 10;

(async () => {
  const browser = await chromium.launch();
  const errors = [];
  /** A browser context with its own client address (the Worker rate limits per address). */
  const newCtx = async (viewport = { width: 390, height: 844 }, extra = {}) => {
    const c = await browser.newContext({
      viewport,
      baseURL: base,
      extraHTTPHeaders: { "cf-connecting-ip": `10.77.${Math.floor(ipN / 250)}.${ipN++ % 250}` },
      ...extra,
    });
    await c
      .grantPermissions(["clipboard-read", "clipboard-write"], { origin: base })
      .catch(() => {});
    return c;
  };
  const newPage = async (ctx) => {
    const p = await ctx.newPage();
    p.on("pageerror", (e) => errors.push(`${p.url()} ${e.message.slice(0, 80)}`));
    await p.route("**/turnstile/v0/api.js*", (r) => r.fulfill(TURNSTILE));
    return p;
  };
  const shot = async (p, name) => {
    if (!shotDir) return;
    fs.mkdirSync(shotDir, { recursive: true });
    await p.screenshot({ path: `${shotDir}/${name}.png`, fullPage: true });
  };
  const overflow = (p) =>
    p.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

  // ------------------------------------------------------------------ owner-side seeding (API, as the owner UI does)
  const octx = await newCtx();
  const o = await newPage(octx);
  await o.goto("/community/");
  const api = (method, path, body) =>
    o.evaluate(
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
  const partner = await api("POST", "/api/owner/inquiries", {
    kind: "partnership",
    submissionId: crypto.randomUUID(),
    name: "Pat Fictional",
    phone: "(770) 555-0100",
    email: "",
    org: "Fictional Oaks Apartments",
    location: "Dallas, GA",
  });
  if (partner.status !== 201)
    throw new Error(`partner ${partner.status} ${JSON.stringify(partner.json)}`);
  const partnerId = partner.json.inquiry.id;
  const act = await api("POST", `/api/owner/partners/${partnerId}/community/activate`);
  const cid = act.json.settings.communityId;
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
  const mk = async (
    days,
    dlDays,
    start,
    end,
    confirm = false,
    arrival = "Park by the clubhouse (sample).",
  ) => {
    const v = (
      await api("POST", "/api/owner/visits", {
        partnerId,
        localDate: plusDays(days),
        startTime: start,
        endTime: end,
        deadlineLocalDate: plusDays(dlDays),
        deadlineTime: "12:00",
        service: svc,
        publicArrival: arrival,
        idempotencyKey: `e2e-${days}-${Math.random().toString(36).slice(2, 10)}`,
      })
    ).json.visit;
    if (confirm) return (await api("POST", `/api/owner/visits/${v.id}/confirm`)).json.visit;
    return v;
  };
  const vProp = await mk(6, 4, "12:00", "16:00"); // proposed, several times
  const vProp2 = await mk(7, 4, "12:00", "16:00"); // proposed, for the form-focus checks
  const vConf = await mk(8, 5, "12:00", "16:00", true); // confirmed, several times
  const vLast = await mk(9, 6, "12:00", "13:00", true); // confirmed, exactly ONE time
  ok(
    [vProp, vProp2, vConf, vLast].every((v) => v && v.publicId) &&
      vConf.status === "confirmed" &&
      vLast.status === "confirmed",
    "seed: community, two proposed visits, two confirmed visits (one with a single time)",
  );
  const visitPath = (v) => `/community/${cid}/visit/${v.publicId}/`;

  async function fill(p, name, phone, slot = 0) {
    await p.getByTestId("visit-lead").waitFor();
    await p.locator(`label[for="slot-${slot}"]`).click();
    await p.getByLabel(/Your name/).fill(name);
    await p.getByLabel(/Mobile phone/).fill(phone);
    await p.getByLabel(/Vehicle make and model/).fill("Fictional Sedan");
    if (await p.getByRole("checkbox").count()) await p.getByRole("checkbox").check();
    await p.waitForTimeout(350); // the mocked Turnstile token arrives after ~30 ms
  }

  // ================================================================== 1. landing page
  {
    const c = await newCtx();
    const p = await newPage(c);
    await p.goto(`/community/${cid}/`);
    await p.getByRole("heading", { level: 1, name: "Fictional Oaks Apartments" }).waitFor();
    const t = await p.locator("main").innerText();
    ok(
      /Decision by\s*\n?\s*(Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday), [A-Z][a-z]+ \d{1,2} at \d/.test(
        t,
      ),
      "1 landing: 'Decision by' carries weekday AND date",
    );
    ok(
      (await p.getByRole("link", { name: /Request a time/ }).count()) >= 2,
      "1 landing: proposed visits keep 'Request a time'",
    );
    ok(
      (await p.getByRole("link", { name: /Book a time/ }).count()) >= 1,
      "1 landing: confirmed visits keep 'Book a time'",
    );
    const key = await p.getByTestId("visit-key").innerText();
    ok(
      /Proposed:[\s\S]*provisional/.test(key) && /Confirmed:[\s\S]*going ahead/.test(key),
      "1 landing: proposed/confirmed explained once above the list",
    );
    const dupes = (t.match(/provisional/g) ?? []).length;
    ok(dupes === 1, `1 landing: the provisional sentence is not repeated on every card (${dupes})`);
    ok((await overflow(p)) <= 0, "1 landing: no horizontal overflow at 390");
    await shot(p, "landing-390");
    await c.close();
  }

  // ================================================================== 2. provisional request, copy, fresh context, reload
  const copiedLinks = [];
  let requestedLink;
  {
    const c = await newCtx();
    const p = await newPage(c);
    await p.goto(visitPath(vProp));
    await fill(p, "Fictional Resident One", "(770) 555-0101", 0);
    await p.getByRole("button", { name: "Request this time" }).click();
    const res = p.getByTestId("request-result");
    await res.waitFor();
    const rt = await res.innerText();
    ok(
      /Not confirmed yet/.test(rt) &&
        (await p.getByTestId("status-badge").innerText()).includes("Not confirmed yet"),
      "2 provisional acknowledgement: 'Not confirmed yet' badge (text + icon)",
    );
    ok(
      /Your request is received/.test(await p.getByTestId("result-heading").innerText()),
      "2 provisional heading",
    );
    ok(
      /Decision by\s*\n?\s*\w+day, \w+ \d+ at/.test(rt) && /not guaranteed/.test(rt),
      "2 provisional: Decision by weekday+date and 'not guaranteed'",
    );
    ok(
      /Requested time/.test(rt) &&
        (await res.locator("dt", { hasText: "Your time" }).count()) === 0,
      "2 provisional: time labelled 'Requested time'",
    );
    ok(
      /Save this link to check whether your appointment is confirmed\. Keep it private—it gives access to your appointment details\./.test(
        rt,
      ),
      "2 private-link wording present",
    );
    ok(
      /\bConfirmed\b/.test(await p.getByTestId("status-badge").innerText()) === false,
      "2 provisional never shows the Confirmed badge",
    );
    await shot(p, "ack-provisional-390");
    await p.getByRole("button", { name: "Copy private link" }).click();
    const clip = await p.evaluate(() => navigator.clipboard.readText());
    const fieldVal = await p.getByLabel("Private status link").inputValue();
    ok(
      clip === fieldVal && /\/community\/status\/#[A-Za-z0-9_-]{8,}$/.test(clip),
      "2 'Copy private link' puts the exact status address on the clipboard",
    );
    ok(
      (await p.getByRole("status").filter({ hasText: "Private link copied." }).count()) > 0,
      "2 copy confirmation is announced (role=status)",
    );
    requestedLink = clip;
    copiedLinks.push(clip);
    ok(
      (await p.getByRole("link", { name: "Open status page" }).getAttribute("rel"))?.includes(
        "noreferrer",
      ),
      "2 'Open status page' link carries rel=noreferrer",
    );
    ok((await overflow(p)) <= 0, "2 acknowledgement: no horizontal overflow at 390");
    await c.close();
  }
  {
    // THE copied address, opened in a brand-new browser context (no shared storage or cookies), then reloaded.
    const c = await newCtx();
    const p = await newPage(c);
    const seen = [];
    p.on("request", (r) =>
      seen.push({ url: r.url(), ref: r.headers()["referer"] ?? "", body: r.postData() ?? "" }),
    );
    await p.goto(requestedLink);
    await p.getByTestId("status-requested").waitFor();
    ok(
      /Your request is received/.test(await p.locator("main h1").first().innerText()),
      "3 copied address opens the appointment in a FRESH browser context",
    );
    ok(
      new URL(p.url()).hash === new URL(requestedLink).hash,
      "3 the token stays in the address bar (fragment kept)",
    );
    await p.reload();
    await p.getByTestId("status-requested").waitFor();
    ok(
      new URL(p.url()).hash === new URL(requestedLink).hash,
      "3 reload: still works, address unchanged",
    );
    const tok = new URL(requestedLink).hash.slice(1);
    ok(
      seen.every((r) => !r.url.includes(tok) && !r.ref.includes(tok)),
      "3 the token is in no request URL and no Referer",
    );
    ok(
      seen.filter((r) => r.body.includes(tok)).every((r) => r.url.endsWith("/api/public/status")),
      "3 the token travels only in the body of POST /api/public/status",
    );
    const storage = await p.evaluate(() => ({
      s: Object.keys(sessionStorage).filter((k) => !/^tsr-/.test(k)).length,
      l: localStorage.length,
      c: document.cookie,
    }));
    ok(
      storage.s === 0 && storage.l === 0 && storage.c === "",
      `3 nothing is kept in sessionStorage, localStorage or cookies (${JSON.stringify(storage)})`,
    );
    ok(
      /Save this link to check whether your appointment is confirmed\. Keep it private/.test(
        await p.locator("main").innerText(),
      ),
      "3 status page repeats the private-link wording (and it is true)",
    );
    // Copy private link on the status page copies the address-bar value
    await p.getByRole("button", { name: "Copy private link" }).click();
    const clip = await p.evaluate(() => navigator.clipboard.readText());
    ok(clip === requestedLink, "3 status page 'Copy private link' copies the same address");
    await shot(p, "status-provisional-390");
    ok((await overflow(p)) <= 0, "3 status page: no horizontal overflow at 390");
    // other tab / bookmark simulation: same address again in yet another fresh context
    const c2 = await newCtx();
    const p2 = await newPage(c2);
    await p2.goto(requestedLink);
    await p2.getByTestId("status-requested").waitFor();
    ok(true, "3 a second fresh context (bookmark opened later) also works");
    await c2.close();
    // no fragment at all: guidance, not a blame message
    const c3 = await newCtx();
    const p3 = await newPage(c3);
    await p3.goto("/community/status/");
    await p3.getByRole("heading", { level: 1, name: /Open your private status link/ }).waitFor();
    const t3 = await p3.locator("main").innerText();
    ok(
      /Open your private status link/.test(t3) && !/couldn't find/i.test(t3),
      "3 /community/status/ with no link shows guidance, not 'couldn't find'",
    );
    await shot(p3, "status-nolink-390");
    // invalid token
    await p3.goto("/community/status/#AAAAAAAAAAAAAAAAAAAAAA");
    await p3
      .waitForFunction(
        () =>
          /couldn't find that appointment/.test(document.querySelector("main")?.innerText ?? ""),
        null,
        { timeout: 8000 },
      )
      .catch(() => {});
    ok(
      /couldn't find that appointment/i.test(await p3.locator("main h1").first().innerText()),
      "3 an invalid token is rejected with the generic message",
    );
    await c3.close();
    await c.close();
  }

  // ================================================================== 4. two links are independent
  {
    const c = await newCtx();
    const p = await newPage(c);
    await p.goto(visitPath(vProp));
    await fill(p, "Fictional Resident Two", "(770) 555-0102", 1);
    await p.getByRole("button", { name: "Request this time" }).click();
    await p.getByTestId("request-result").waitFor();
    const second = await p.getByLabel("Private status link").inputValue();
    const refTwo = (await p.getByTestId("result-ref").innerText()).trim();
    copiedLinks.push(second);
    ok(second !== requestedLink, "4 a second request gets its own private link");
    const q = await newCtx();
    const sp = await newPage(q);
    await sp.goto(second);
    await sp.getByTestId("status-requested").waitFor();
    ok(
      (await sp.locator("main").innerText()).includes(refTwo),
      "4 each link shows its own appointment reference",
    );
    // pasting the first link into the same tab replaces the second at once
    await sp.goto(requestedLink);
    await sp.getByTestId("status-requested").waitFor();
    await sp.waitForTimeout(300);
    ok(
      !(await sp.locator("main").innerText()).includes(refTwo),
      "4 pasting the other link into the tab never shows the previous reservation",
    );
    await q.close();
    await c.close();
  }

  // ================================================================== 5. owner confirms while the status page is open
  {
    const c = await newCtx();
    const p = await newPage(c);
    await p.goto(requestedLink);
    await p.getByTestId("status-requested").waitFor();
    const confirmed = await api("POST", `/api/owner/visits/${vProp.id}/confirm`);
    ok(confirmed.status === 200, "5 owner confirms the visit (owner API)");
    await p.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
    await p.getByTestId("status-confirmed").waitFor({ timeout: 8000 });
    ok(
      /Your appointment is confirmed/.test(await p.locator("main h1").first().innerText()),
      "5 returning to the tab shows the confirmation WITHOUT a manual reload",
    );
    const ct = await p.locator("main").innerText();
    ok(
      /Confirmed/.test(await p.getByTestId("status-badge").innerText()) &&
        /Your time/.test(ct) &&
        !/Requested time/.test(ct),
      "5 confirmed status: Confirmed badge, 'Your time' (not 'Requested time')",
    );
    ok(
      /Park by the clubhouse/.test(ct) &&
        /\$65/.test(ct) &&
        /About 45 min/.test(ct) &&
        /Contact Bob to make changes/.test(ct),
      "5 confirmed status: parking, price, duration, contact for changes",
    );
    ok(
      (await p.getByRole("button", { name: "Copy details" }).count()) === 1 &&
        (await p.getByRole("button", { name: "Save details" }).count()) === 1 &&
        (await p.getByRole("button", { name: "Add to calendar" }).count()) === 1,
      "5 confirmed status: Copy details / Save details / Add to calendar",
    );
    ok(
      /one-time copy[\s\S]*won't update/.test(ct),
      "5 calendar caption: one-time copy, no implied sync",
    );
    ok(
      (await p.getByRole("button", { name: "Copy private link" }).count()) === 1,
      "5 confirmed status keeps 'Copy private link'",
    );
    await shot(p, "status-confirmed-390");
    // Check again
    await p.getByRole("button", { name: "Check again" }).click();
    await p.waitForTimeout(500);
    ok(
      /Last checked/.test(await p.getByTestId("status-refresh").innerText()),
      "5 'Check again' control shows when it last checked",
    );
    // calendar download
    const [dl] = await Promise.all([
      p.waitForEvent("download"),
      p.getByRole("button", { name: "Add to calendar" }).click(),
    ]);
    const ics = fs.readFileSync(await dl.path(), "utf8").replace(/\r?\n[ \t]/g, "");
    ok(
      /BEGIN:VEVENT/.test(ics) && /does not update automatically/i.test(ics.replace(/\\n/g, " ")),
      `5 .ics is a one-time copy (says it will not update): ${JSON.stringify(ics.slice(0, 600))}`,
    );
    // a rate-limited re-read keeps the answer and says so
    await p.route("**/api/public/status", (r) =>
      r.fulfill({
        status: 429,
        contentType: "application/json",
        body: JSON.stringify({ ok: false, code: "rate_limited", message: "slow down" }),
      }),
    );
    await p.getByRole("button", { name: "Check again" }).click();
    await p.getByText(/Too many checks just now/).waitFor();
    ok(
      (await p.getByTestId("status-confirmed").count()) === 1,
      "5 a rate-limited re-check keeps the last answer on screen with an honest note",
    );
    await c.close();
    // fresh page: rate limited first read
    const c2 = await newCtx();
    const p2 = await newPage(c2);
    await p2.route("**/api/public/status", (r) =>
      r.fulfill({
        status: 429,
        contentType: "application/json",
        body: JSON.stringify({ ok: false, code: "rate_limited", message: "slow down" }),
      }),
    );
    await p2.goto(requestedLink);
    await p2.getByRole("heading", { level: 1, name: "Please try again shortly." }).waitFor();
    ok(
      !/couldn't find that appointment/i.test(await p2.locator("main").innerText()),
      "5 a rate-limited first read says to try again shortly, not 'couldn't find'",
    );
    await shot(p2, "status-ratelimited-390");
    await c2.close();
  }

  // ================================================================== 6. confirmed booking acknowledgement
  {
    const c = await newCtx();
    const p = await newPage(c);
    await p.goto(visitPath(vConf));
    await fill(p, "Fictional Resident Three", "(770) 555-0103", 0);
    await p.getByRole("button", { name: "Book this time" }).click();
    const res = p.getByTestId("request-result");
    await res.waitFor();
    const rt = await res.innerText();
    ok(
      /Your appointment is confirmed/.test(await p.getByTestId("result-heading").innerText()) &&
        (await p.getByTestId("status-badge").innerText()).includes("Confirmed"),
      "6 confirmed acknowledgement: heading + Confirmed badge",
    );
    ok(
      /Fictional Oaks Apartments/.test(rt) &&
        /Your time/.test(rt) &&
        !/Requested time/.test(rt) &&
        /Express Interior Refresh/.test(rt) &&
        /\$65/.test(rt) &&
        /About 45 min/.test(rt),
      "6 shows community, 'Your time', service, price, duration immediately",
    );
    ok(
      /Park by the clubhouse/.test(rt) && /Contact Bob to make changes/.test(rt),
      "6 shows configured parking and the contact for changes",
    );
    ok(
      !/Decision by|not guaranteed|Not confirmed yet/.test(rt),
      "6 never carries provisional wording",
    );
    ok(
      (await p.getByRole("button", { name: "Copy details" }).count()) === 1 &&
        (await p.getByRole("button", { name: "Save details" }).count()) === 1 &&
        (await p.getByRole("button", { name: "Add to calendar" }).count()) === 1,
      "6 Copy details / Save details / Add to calendar are on the acknowledgement",
    );
    await p.getByRole("button", { name: "Copy details" }).click();
    const clip = await p.evaluate(() => navigator.clipboard.readText());
    ok(
      /Fictional Oaks Apartments/.test(clip) &&
        /\$65/.test(clip) &&
        /Park by the clubhouse/.test(clip) &&
        !/#/.test(clip),
      "6 copied details hold the appointment but not the private link",
    );
    ok(
      (await p.getByRole("status").filter({ hasText: "Appointment details copied." }).count()) > 0,
      "6 'details copied' is announced",
    );
    await shot(p, "ack-confirmed-390");
    ok((await overflow(p)) <= 0, "6 confirmed acknowledgement: no horizontal overflow at 390");
    await c.close();
  }

  // ================================================================== 7. failed submit moves focus to the summary
  for (const vp of [
    { width: 390, height: 844 },
    { width: 390, height: 560 },
    { width: 360, height: 500 },
    { width: 320, height: 640 },
  ]) {
    const c = await newCtx(vp);
    const p = await newPage(c);
    await p.goto(visitPath(vProp2));
    await p.getByTestId("visit-lead").waitFor();
    await p.waitForTimeout(300);
    await p.getByRole("button", { name: "Request this time" }).click();
    await p.getByTestId("request-error-summary").waitFor();
    await p.waitForTimeout(250);
    const r = await p.evaluate(() => {
      const a = document.activeElement;
      const rect = a.getBoundingClientRect();
      const hdr = document.querySelector("header");
      const hb =
        hdr && getComputedStyle(hdr).position !== "static" ? hdr.getBoundingClientRect().bottom : 0;
      return {
        id: a.getAttribute("data-testid"),
        top: rect.top,
        bottom: rect.bottom,
        vh: innerHeight,
        hb,
      };
    });
    ok(
      r.id === "request-error-summary" && r.top >= r.hb - 1 && r.top < r.vh,
      `7 ${vp.width}x${vp.height}: focus is on the error summary, in view and below the sticky header (top ${Math.round(r.top)}, header ${Math.round(r.hb)})`,
    );
    await p.getByRole("link", { name: /Appointment time/ }).click();
    const s = await p.evaluate(() => {
      const a = document.activeElement;
      const rect = a.getBoundingClientRect();
      const lab = document.querySelector(`label[for="${a.id}"]`)?.getBoundingClientRect();
      const hdr = document.querySelector("header");
      const hb =
        hdr && getComputedStyle(hdr).position !== "static" ? hdr.getBoundingClientRect().bottom : 0;
      return {
        name: a.getAttribute("name"),
        disabled: a.disabled,
        labelTop: lab ? lab.top : -1,
        hb,
        vh: innerHeight,
      };
    });
    ok(
      s.name === "slot" && !s.disabled && s.labelTop >= s.hb - 1 && s.labelTop < s.vh,
      `7 ${vp.width}x${vp.height}: the 'Appointment time' error links to a selectable time that is visible (label top ${Math.round(s.labelTop)})`,
    );
    if (vp.width === 390 && vp.height === 844) await shot(p, "form-error-390");
    ok((await overflow(p)) <= 0, `7 ${vp.width}: no horizontal overflow on the visit page`);
    await c.close();
  }

  // ================================================================== 8. the LAST time is taken while a resident is typing
  {
    const a = await newCtx();
    const pa = await newPage(a);
    await pa.goto(visitPath(vLast));
    await fill(pa, "Fictional Resident A", "(770) 555-0104", 0);
    // resident B books the only time first (through the UI, as a real second person)
    const b = await newCtx();
    const pb = await newPage(b);
    await pb.goto(visitPath(vLast));
    await fill(pb, "Fictional Resident B", "(770) 555-0105", 0);
    await pb.getByRole("button", { name: "Book this time" }).click();
    await pb.getByTestId("request-result").waitFor();
    ok(true, "8 resident B books the single time");
    await pa.getByRole("button", { name: "Book this time" }).click();
    const note = pa.getByTestId("request-notice");
    await note.waitFor();
    await pa.waitForTimeout(600); // availability refresh
    const nt = await note.innerText();
    ok(/That time has just been taken/.test(nt), `8 specific message: "${nt.slice(0, 80)}"`);
    ok(
      (await pa.getByLabel(/Your name/).inputValue()) === "Fictional Resident A" &&
        (await pa.getByLabel(/Mobile phone/).inputValue()) === "(770) 555-0104",
      "8 the typed details are kept (not swapped for a bare 'All times booked')",
    );
    ok(
      /no other times are left/.test(nt) &&
        (await pa.getByTestId("request-no-times").count()) === 1,
      "8 the last time: alternatives are offered",
    );
    const alt = pa.getByTestId("request-no-times");
    ok(
      (await alt.getByRole("link", { name: "Check the community page" }).count()) === 1 &&
        (await alt.getByRole("link", { name: "Request a private detail" }).count()) === 1,
      "8 alternatives: community page and private detail",
    );
    ok(
      await pa.getByRole("button", { name: "Book this time" }).isDisabled(),
      "8 the booking button is disabled when nothing is left",
    );
    ok(
      (await pa.evaluate(() => document.activeElement?.getAttribute("data-testid"))) ===
        "request-notice",
      "8 focus moves to the explanation",
    );
    await shot(pa, "last-slot-taken-390");
    // never claim a taken time: the server refuses it directly
    const direct = await pa.evaluate(
      async ([cid, vid]) => {
        const r = await fetch(`/api/public/community/${cid}/visits/${vid}/requests`, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            slotIndex: 0,
            name: "Sneaky Fictional",
            phone: "(770) 555-0199",
            vehicle: "Car",
            suitableConfirmed: true,
            requestId: crypto.randomUUID(),
            turnstileToken: "XXXX.DUMMY.TOKEN.XXXX",
          }),
        });
        return { status: r.status, json: await r.json().catch(() => null) };
      },
      [cid, vLast.publicId],
    );
    ok(
      direct.status !== 201 &&
        direct.json &&
        direct.json.ok === false &&
        direct.json.code === "slot_taken",
      `8 the server refuses a taken time even when the page is bypassed (${direct.status} ${direct.json && direct.json.code})`,
    );
    await a.close();
    await b.close();
  }

  // ================================================================== 9. before JavaScript arrives
  {
    const c = await newCtx({ width: 390, height: 844 }, { javaScriptEnabled: false });
    const p = await c.newPage();
    for (const path of [`/community/${cid}/`, visitPath(vProp), "/community/status/"]) {
      await p.goto(path);
      const t = await p.locator("main").innerText();
      ok(
        /Bob's Mobile Detail/i.test(t) && /\(\d{3}\) \d{3}-\d{4}/.test(t),
        `9 no-JS ${path.replace(cid, "<community>").replace(vProp.publicId, "<visit>")}: business name and phone are visible`,
      );
      ok(
        (await p.locator('main a[href^="tel:"]').count()) >= 1 &&
          (await p.locator('main a[href^="sms:"]').count()) >= 1,
        "9 no-JS: tappable call and text links",
      );
      ok(/needs JavaScript/.test(t), "9 no-JS: plain message says the page needs JavaScript");
      ok(
        !/\$\d/.test(t) && !/Fictional/.test(t),
        "9 no-JS: no fake prices, no visit or resident details",
      );
    }
    await shot(p, "prejs-390");
    await c.close();
    // JS present in the page but slow: block the scripts for a while
    const c2 = await newCtx();
    const p2 = await c2.newPage();
    await p2.route("**/assets/*.js", (r) => r.abort());
    await p2.goto(`/community/${cid}/`);
    await p2.waitForTimeout(800);
    const t2 = await p2.locator("main").innerText();
    ok(
      /Bob's Mobile Detail/i.test(t2) &&
        /\(\d{3}\) \d{3}-\d{4}/.test(t2) &&
        /Loading your community page/.test(t2),
      "9 scripts blocked: the loading shell still shows business name, phone and a plain message",
    );
    await c2.close();
  }

  // ================================================================== 10. slot tile accessible text + overflow at 320
  {
    const c = await newCtx({ width: 320, height: 640 });
    const p = await newPage(c);
    await p.goto(visitPath(vConf));
    await p.getByTestId("visit-lead").waitFor();
    const names = await p.evaluate(() =>
      [...document.querySelectorAll('input[name="slot"]')].map((i) => ({
        off: i.disabled,
        label: document.querySelector(`label[for="${i.id}"]`)?.textContent ?? "",
      })),
    );
    ok(
      names.length > 0 && names.every((n) => !/, |unavailable/i.test(n.label)),
      `10 slot tile text has no stray comma or duplicated 'unavailable' (${JSON.stringify(names.map((n) => n.label))})`,
    );
    for (const path of [
      `/community/${cid}/`,
      visitPath(vProp2),
      visitPath(vConf),
      requestedLink,
      "/community/status/",
    ]) {
      await p.goto(path);
      await p.locator("main h1").first().waitFor();
      await p.waitForTimeout(500);
      ok(
        (await overflow(p)) <= 0,
        `10 no horizontal overflow at 320 on ${path
          .replace(/#.*/, "#…")
          .replace(cid, "<community>")
          .replace(/visit\/[^/]+/, "visit/<id>")}`,
      );
    }
    await c.close();
  }

  ok(errors.length === 0, `no page errors (${errors.slice(0, 3).join(" | ")})`);
  await browser.close();
  console.log(failures ? `\n${failures} FAILED` : "\nall passed");
  process.exit(failures ? 1 : 0);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
