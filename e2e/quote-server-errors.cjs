/* Public quote form vs REAL server rejections, in a real browser (customer-conversion requirement).
 *
 * The browser's own request is intercepted and ONE field is made invalid, so the real Worker code (e2e/local-server.ts,
 * in-memory D1, mocked Turnstile) answers with a real `invalid_input` (400) or `pricing_changed` (409). For every field
 * from each step the script asserts: the form lands on the right step, the input is RENDERED and visible, its error
 * text is visible and linked with aria-describedby, the error summary lists and links it, focus is on the input,
 * every other answer is kept, correcting it and sending again succeeds, exactly ONE inquiry is stored (read from the
 * owner API) and the estimate is unchanged. axe runs on each error state at 390 / 320 / 1440 px.
 *
 *   E2E_STAGING=1 E2E_ROOT=<staging-like build>/.output/public PORT=5200 node_modules/.bin/jiti e2e/local-server.ts
 *   E2E_OWNER_KEY=<owner key printed by the server> node e2e/quote-server-errors.cjs http://localhost:5200 [--axe=<axe.min.js>]
 *
 * The build needs a (dummy) Turnstile key so the page asks for the mocked token:
 *   VITE_DEMO_MODE=false VITE_APP_ENV=staging VITE_SITE_URL=https://example.test \
 *   VITE_TURNSTILE_SITE_KEY=1x00000000000000000000AA npm run build:static
 * Needs `playwright`. Customer data here is fictional. Exit code 1 on any FAIL. */
const { chromium } = require("playwright");
const fs = require("node:fs");

const argv = process.argv.slice(2);
const base = argv.find((a) => !a.startsWith("--")) ?? "http://localhost:5200";
const axePath = argv.find((a) => a.startsWith("--axe="))?.slice(6) ?? process.env.E2E_AXE;
const OWNER_KEY = process.env.E2E_OWNER_KEY ?? "";
const ONLY = argv.find((a) => a.startsWith("--only="))?.slice(7);
const VIEWPORTS = [
  { width: 390, height: 844 },
  { width: 320, height: 640 },
  { width: 1440, height: 900 },
];
let failures = 0;
const ok = (c, m) => {
  console.log(`${c ? "PASS" : "FAIL"}  ${m}`);
  if (!c) failures++;
};

/* ------------------------------------------------------------------------------------------ what the form shows */
// The messages in src/features/quote/flow.ts SERVER_FIELD_MESSAGES (partial, so wording can be polished).
const FIELD = {
  vehicle: {
    step: 1,
    err: "vehicle-err",
    label: "Vehicle type",
    msg: /choose the type of vehicle again/,
  },
  makeModel: {
    step: 1,
    err: "make-model-err",
    label: "Make and model",
    msg: /shorten the make and model/,
  },
  service: {
    step: 2,
    err: "service-err",
    label: "Service",
    msg: /can't be requested for this vehicle/,
  },
  extras: { step: 2, err: "extras-err", label: "Optional extras", msg: /extras can't be added/ },
  additionalVehicle: {
    step: 2,
    err: "additionalVehicle-err",
    label: "Another vehicle",
    msg: /another vehicle/,
  },
  vehicle2: {
    step: 2,
    err: "vehicle2-err",
    label: "Second vehicle type",
    msg: /type of the second vehicle again/,
  },
  makeModel2: {
    step: 2,
    err: "make-model-2-err",
    label: "Second vehicle make and model",
    msg: /shorten the second vehicle/,
  },
  city: { step: 3, err: "city-err", label: "City", msg: /check your city/ },
  zip: {
    step: 3,
    err: "zip-err",
    label: "ZIP code",
    msg: /5-digit ZIP|couldn't use this ZIP code/,
  },
  date: {
    step: 3,
    err: "date-err",
    label: "Preferred date",
    msg: /later date within the next year/,
  },
  time: { step: 3, err: "time-err", label: "Preferred time", msg: /preferred time again/ },
  firstName: { step: 3, err: "firstName-err", label: "First name", msg: /check your first name/ },
  phone: {
    step: 3,
    err: "phone-err",
    label: "Phone number",
    msg: /couldn't use this phone number|10-digit phone/,
  },
  contactPreference: {
    step: 3,
    err: "pref-err",
    label: "How to reach you",
    msg: /how you'd like Bob to reach you again/,
  },
  email: {
    step: 3,
    err: "email-err",
    label: "Email",
    msg: /couldn't use this email address|email address like/,
  },
  notes: { step: 3, err: "notes-err", label: "Notes", msg: /too long/ },
  request: {
    step: 3,
    err: "request-err",
    label: "Your request",
    msg: /couldn't check part of this request/,
  },
};
const HEADINGS = { 1: /^Vehicle$/, 2: /^Service$/, 3: /^Contact$/ };

/* ------------------------------------------------------------------------------------------------- the answers */
const future = (days) => new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10);
const DATE = future(21);
const ANSWERS = {
  vehicle: "suv",
  makeModel: "Ford Escape",
  service: "thorough-clean",
  extras: ["pet-hair-removal"],
  additionalVehicle: true,
  city: "Hiram",
  zip: "30141",
  date: DATE,
  time: "morning",
  firstName: "Sam",
  vehicle2: "truck",
  makeModel2: "Ford Ranger",
  lastName: "Lee",
  street: "12 Sample St",
  phone: "(770) 555-0100",
  contactPreference: "text",
  notes: "Gate code is 1234",
};

// The real input is visually hidden: bring its visible label to the middle of the screen first (a customer taps the
// label; a hidden 1px input sitting on the screen edge would otherwise be "in view" but not clickable).
const labelled = (loc) => {
  for (const m of ["check", "uncheck"]) {
    const orig = loc[m].bind(loc);
    loc[m] = async (o) => {
      await loc.evaluate((el) => el.closest("label")?.scrollIntoView({ block: "center" }));
      return orig(o);
    };
  }
  return loc;
};
const radio = (p, n) => labelled(p.getByRole("radio", { name: n }));
const check = (p, n) => labelled(p.getByRole("checkbox", { name: n }));
const cont = (p) => p.getByRole("button", { name: /Continue/ }).click();
const heading = (p) => p.getByTestId("step-heading");
// The email box only exists when email is the contact method.
const EMAIL = "sam@example.com";
const retype = async (loc, v) => {
  await loc.fill(v === "" ? "x" : v.slice(0, -1));
  await loc.fill(v);
};
const onStep = (p, n) => heading(p).filter({ hasText: HEADINGS[n] }).waitFor();

async function fillAll(page, o = {}) {
  await page.goto("/request-quote/");
  await page.getByTestId("quote-flow").waitFor();
  // The answers stay off until the page's script is running.
  await page.locator("#quote-form fieldset.step-in:enabled").waitFor();
  await radio(page, "SUV / Crossover").check({ force: true });
  await page.locator("#make-model").fill(ANSWERS.makeModel);
  await cont(page);
  await onStep(page, 2);
  await radio(page, /Thorough Clean/).check({ force: true });
  if (o.extras !== false) await check(page, /Pet hair removal/).check({ force: true });
  await check(page, /Another vehicle needs cleaning/).check({ force: true });
  await radio(page.getByTestId("vehicle-2"), "Pickup truck").check({ force: true });
  await page.getByLabel(/^Second vehicle make and model/).fill(ANSWERS.makeModel2);
  await cont(page);
  await onStep(page, 3);
  await page.getByLabel(/^City/).fill(ANSWERS.city);
  await page.getByLabel(/^ZIP code/).fill(ANSWERS.zip);
  await page.getByRole("button", { name: /When works for you/ }).click();
  await page.getByLabel(/^Preferred date/).fill(ANSWERS.date);
  await radio(page, /Morning/).check({ force: true });
  await page.getByLabel(/^First name/).fill(ANSWERS.firstName);
  await page.getByLabel(/^Last name/).fill(ANSWERS.lastName);
  await page.getByLabel(/^Street address/).fill(ANSWERS.street);
  await page.getByLabel(/^Phone number/).fill(ANSWERS.phone);
  if (o.email) {
    await radio(page, "Email").check({ force: true });
    await page.locator("#email").fill(EMAIL);
  } else await radio(page, "Text").check({ force: true });
  await page.getByRole("button", { name: /Anything else Bob should know/ }).click();
  await page.locator("#notes").fill(ANSWERS.notes);
}

/** Every answer currently in the DOM (only the current step's inputs exist). */
const readStep = (page) =>
  page.evaluate(() => {
    const out = {};
    const val = (sel) => document.querySelector(sel)?.value;
    const checkedVals = (n) =>
      [...document.querySelectorAll(`#quote-form input[name="${n}"]:checked`)]
        .map((e) => e.value)
        .sort();
    if (document.querySelector('input[name="vehicle"]')) {
      out.vehicle = checkedVals("vehicle")[0] ?? "";
      out.makeModel = val("#make-model");
    }
    if (document.querySelector('input[name="service"]')) {
      out.service = checkedVals("service")[0] ?? "";
      out.extras = checkedVals("extras");
      out.additionalVehicle = checkedVals("additionalVehicle").length === 1;
      out.vehicle2 = checkedVals("vehicle2")[0] ?? "";
      out.makeModel2 = val("#make-model-2");
    }
    if (document.querySelector("#city")) {
      out.city = val("#city");
      out.zip = val("#zip");
      out.date = val("#date");
      out.time = checkedVals("time")[0] ?? "";
      out.firstName = val("#firstName");
      out.lastName = val("#lastName");
      out.street = val("#street");
      out.phone = val("#phone");
      out.contactPreference = checkedVals("contactPreference")[0] ?? "";
      out.email = val("#email");
      out.notes = val("#notes") ?? "";
    }
    return out;
  });

/** Walks 1 -> 2 -> 3 with Continue (the form must be error-free for this) and returns every answer. */
async function collectAll(page) {
  const back = page.getByTestId("progress").getByRole("button", { name: /Vehicle/ });
  if (await back.count()) await back.click();
  await onStep(page, 1);
  const all = { ...(await readStep(page)) };
  await cont(page);
  await onStep(page, 2);
  Object.assign(all, await readStep(page));
  await cont(page);
  await onStep(page, 3);
  Object.assign(all, await readStep(page));
  return all;
}

const estimateText = (page) => page.getByTestId("final-summary").innerText();

async function axeCheck(page, label) {
  if (!axePath || !fs.existsSync(axePath)) return;
  // Scrolled content passes under the sticky site header, which axe counts as obscured: check from the top.
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.addScriptTag({ path: axePath });
  const res = await page.evaluate(async () => {
    const r = await window.axe.run(document, {
      runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"] },
    });
    return r.violations.map((v) => `${v.id} (${v.nodes.length}): ${v.nodes[0].target.join(" ")}`);
  });
  ok(res.length === 0, `axe: ${label}${res.length ? " -> " + res.join(" | ") : ""}`);
}

/* --------------------------------------------------------------------------------------------------- the cases */
const INQ = (f) => (i) => f(i);
const CASES = [
  // step 1
  {
    name: "vehicle",
    fields: ["vehicle"],
    code: "invalid_input",
    mutate: INQ((i) => (i.vehicle = "bike")),
    fix: async (p) => {
      await radio(p, "Car / Sedan / Coupe").check({ force: true });
      await radio(p, "SUV / Crossover").check({ force: true });
    },
  },
  {
    name: "makeModel",
    fields: ["makeModel"],
    code: "invalid_input",
    mutate: INQ((i) => (i.makeModel = "x".repeat(81))),
    fix: (p) => retype(p.locator("#make-model"), ANSWERS.makeModel),
  },
  // step 2
  {
    name: "service",
    fields: ["serviceId"],
    code: "invalid_input",
    extras: false,
    mutate: INQ((i) => (i.serviceId = "Bad Id!")),
    fix: async (p) => {
      await radio(p, /Exterior Shine/).check({ force: true });
      await radio(p, /Thorough Clean/).check({ force: true });
    },
  },
  {
    name: "extras",
    fields: ["extras"],
    code: "invalid_input",
    mutate: INQ((i) => (i.extras = ["not-an-extra"])),
    fix: async (p) => {
      await check(p, /Pet hair removal/).uncheck({ force: true });
      await check(p, /Pet hair removal/).check({ force: true });
    },
  },
  {
    name: "additionalVehicle",
    fields: ["additionalVehicle"],
    code: "invalid_input",
    mutate: INQ((i) => (i.additionalVehicle = "yes")),
    fix: async (p) => {
      await check(p, /Another vehicle needs cleaning/).uncheck({ force: true });
      await check(p, /Another vehicle needs cleaning/).check({ force: true });
    },
  },
  {
    name: "vehicle2",
    fields: ["vehicle2"],
    code: "invalid_input",
    mutate: INQ((i) => (i.vehicle2 = "bike")),
    fix: async (p) => {
      const second = p.getByTestId("vehicle-2");
      await radio(second, "SUV / Crossover").check({ force: true });
      await radio(second, "Pickup truck").check({ force: true });
    },
  },
  {
    name: "makeModel2",
    fields: ["makeModel2"],
    code: "invalid_input",
    mutate: INQ((i) => (i.makeModel2 = "x".repeat(81))),
    fix: (p) => retype(p.getByLabel(/^Second vehicle make and model/), ANSWERS.makeModel2),
  },
  // step 3
  {
    name: "zip",
    fields: ["zip"],
    code: "invalid_input",
    mutate: INQ((i) => (i.zip = "1234")),
    fix: (p) => retype(p.getByLabel(/^ZIP code/), ANSWERS.zip),
  },
  {
    name: "city",
    fields: ["city"],
    code: "invalid_input",
    mutate: INQ((i) => (i.city = "c".repeat(61))),
    fix: (p) => retype(p.getByLabel(/^City/), ANSWERS.city),
  },
  {
    name: "date",
    fields: ["date"],
    code: "invalid_input",
    mutate: INQ((i) => (i.date = "2020-01-01")),
    fix: async (p) => {
      await p.getByLabel(/^Preferred date/).fill(future(22));
      await p.getByLabel(/^Preferred date/).fill(ANSWERS.date);
    },
  },
  {
    name: "time",
    fields: ["time"],
    code: "invalid_input",
    mutate: INQ((i) => (i.time = "noon")),
    fix: async (p) => {
      await radio(p, /Afternoon/).check({ force: true });
      await radio(p, /Morning/).check({ force: true });
    },
  },
  {
    name: "firstName",
    fields: ["firstName"],
    code: "invalid_input",
    mutate: INQ((i) => (i.firstName = "")),
    fix: (p) => retype(p.getByLabel(/^First name/), ANSWERS.firstName),
  },
  {
    name: "phone",
    fields: ["phone"],
    code: "invalid_input",
    mutate: INQ((i) => (i.phone = "abc")),
    fix: (p) => retype(p.getByLabel(/^Phone number/), ANSWERS.phone),
  },
  {
    name: "contactPreference",
    fields: ["contactPreference"],
    code: "invalid_input",
    mutate: INQ((i) => (i.contactPreference = "fax")),
    fix: async (p) => {
      await radio(p, "Call").check({ force: true });
      await radio(p, "Text").check({ force: true });
    },
  },
  {
    name: "email",
    fields: ["email"],
    code: "invalid_input",
    email: true,
    mutate: INQ((i) => (i.email = "not-an-email")),
    fix: (p) => retype(p.locator("#email"), EMAIL),
  },
  {
    name: "notes",
    fields: ["notes"],
    code: "invalid_input",
    mutate: INQ((i) => (i.notes = "n".repeat(1501))),
    fix: (p) => retype(p.locator("#notes"), ANSWERS.notes),
  },
  // not an input: still a specific message on the last step
  {
    name: "request (unmapped name)",
    fields: ["request"],
    code: "invalid_input",
    mutate: INQ((i) => (i.surprise = 1)),
    fix: (p) => retype(p.getByLabel(/^First name/), ANSWERS.firstName),
  },
];
const FIELD_OF = { "request (unmapped name)": "request" };

/* --------------------------------------------------------------------------------------------------- harness */
let ipn = 0;
async function newSession(browser, vp) {
  const ctx = await browser.newContext({ viewport: vp, baseURL: base });
  const r = await ctx.request.post("/staging/login", {
    form: { password: OWNER_KEY, next: "/" },
    headers: { origin: base },
    maxRedirects: 0,
  });
  if (r.status() !== 303)
    throw new Error(`staging sign-in failed (${r.status()}); set E2E_OWNER_KEY`);
  const total = async () =>
    (await (await ctx.request.get("/api/owner/inquiries?limit=1")).json()).total;
  return { ctx, total };
}

/** A page whose FIRST /api/inquiries request is changed by `mutate` (the Worker answers for real). */
async function openPage(ctx, mutate, opts = {}) {
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message.slice(0, 80)));
  await page.route("**/turnstile/v0/api.js*", (r) =>
    r.fulfill({
      contentType: "text/javascript",
      body: "let cb;window.turnstile={render(el,o){cb=o.callback;setTimeout(()=>cb('XXXX.DUMMY.TOKEN.XXXX'),30);return 'w1'},reset(){setTimeout(()=>cb('XXXX.DUMMY.TOKEN.XXXX'),30)},remove(){}}",
    }),
  );
  const log = [];
  let n = 0;
  await page.route("**/api/inquiries", async (route) => {
    const body = JSON.parse(route.request().postData());
    const first = n++ === 0;
    const sent = structuredClone(body.inquiry);
    if (first && mutate) mutate(body.inquiry);
    // A unique client address per request keeps the Worker's per-IP rate limit out of the way.
    const headers = {
      ...route.request().headers(),
      "cf-connecting-ip": `10.9.${Math.floor(++ipn / 250)}.${ipn % 250}`,
    };
    const resp = await route.fetch({ postData: JSON.stringify(body), headers });
    const text = await resp.text();
    log.push({ sent, status: resp.status(), body: text });
    if (first && opts.lostResponse) {
      // The Worker really stored it; the customer never hears (the connection drops on the way back).
      return route.abort("connectionreset");
    }
    return route.fulfill({ status: resp.status(), headers: resp.headers(), body: text });
  });
  return { page, log, errors };
}

const send = (p) => p.getByRole("button", { name: /Send my booking request/ });
const sendEnabled = (p) =>
  send(p)
    .waitFor()
    .then(() =>
      p.waitForFunction(() => {
        const b = [...document.querySelectorAll("button")].find((x) =>
          /Send my booking request/.test(x.textContent),
        );
        return b && !b.disabled;
      }),
    );

/**
 * Asserts the whole error state for `field` (step, rendered input, text, aria link, summary, focus).
 * One refusal: focus goes straight to the field, which must be on screen. Several refusals (`summaryFirst`, the
 * quote flow's rule): focus lands on the error summary (role=alert, below the sticky header, on screen), whose links
 * take the customer to each field; the field's own focus/visibility is asserted when its link is used.
 */
async function assertErrorState(page, field, label, { summaryFirst = false } = {}) {
  const F = FIELD[field];
  await onStep(page, F.step);
  ok(true, `${label}: lands on step ${F.step} (${await heading(page).innerText()})`);
  const wrap = page.locator(`#quote-form [data-field="${field}"]`);
  ok((await wrap.count()) === 1, `${label}: the input for "${field}" is rendered`);
  const box = await wrap.boundingBox();
  ok(
    !!box && box.height > 0 && box.width > 0,
    `${label}: the input for "${field}" is visible (${box ? Math.round(box.height) : 0}px tall)`,
  );
  const err = page.locator(`#${F.err}`);
  ok(
    (await err.isVisible()) && F.msg.test(await err.innerText()),
    `${label}: error text is visible and specific`,
  );
  const linked = await page.evaluate(
    ({ field, errId }) => {
      const w = document.querySelector(`#quote-form [data-field="${field}"]`);
      const holder = w.matches("[aria-describedby]") ? w : w.closest("[aria-describedby]");
      return (
        field === "request" ||
        (holder?.getAttribute("aria-describedby") ?? "").split(/\s+/).includes(errId)
      );
    },
    { field, errId: F.err },
  );
  ok(linked, `${label}: error is associated through aria-describedby`);
  const sum = page.getByTestId("quote-error-summary");
  const link = sum.getByRole("link", { name: new RegExp(`^${F.label}:`) });
  ok(
    (await sum.isVisible()) &&
      (await sum.getAttribute("role")) === "alert" &&
      (await link.count()) === 1 &&
      F.msg.test(await link.innerText()) &&
      (await link.getAttribute("href")) === `#${field}`,
    `${label}: error summary (role=alert) lists and links the field`,
  );
  if (summaryFirst) {
    ok(
      await page.evaluate(
        () =>
          document.activeElement === document.querySelector('[data-testid="quote-error-summary"]'),
      ),
      `${label}: focus is on the error summary (several problems)`,
    );
  } else {
    await page
      .waitForFunction(
        (field) => {
          const w = document.querySelector(`#quote-form [data-field="${field}"]`);
          const a = document.activeElement;
          return !!w && !!a && (a === w || w.contains(a));
        },
        field,
        { timeout: 4000 },
      )
      .then(
        () => ok(true, `${label}: focus is on the input`),
        () => ok(false, `${label}: focus is on the input (active: ${"?"})`),
      );
  }
  ok(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= document.documentElement.clientWidth,
    ),
    `${label}: no horizontal overflow`,
  );
  // On screen AND not hidden under the sticky site header (what the customer can actually see).
  const inView = await page.evaluate(
    ({ field, summaryFirst }) => {
      const el = summaryFirst
        ? document.querySelector('[data-testid="quote-error-summary"]')
        : document.querySelector(`#quote-form [data-field="${field}"]`);
      const r = el.getBoundingClientRect();
      const hb = document.querySelector("header")?.getBoundingClientRect().bottom ?? 0;
      return r.bottom > Math.max(0, hb) && r.top < innerHeight;
    },
    { field, summaryFirst },
  );
  ok(
    inView,
    `${label}: the ${summaryFirst ? "error summary" : "focused input"} is scrolled into view`,
  );
  await axeCheck(page, `${label} error state`);
}

/* ---------------------------------------------------------------------------------------------- one rejection */
async function runCase(browser, vp, c, session) {
  const field = FIELD_OF[c.name] ?? c.name;
  const label = `${vp.width}px ${c.name}`;
  const { page, log, errors } = await openPage(session.ctx, c.mutate);
  await fillAll(page, { extras: c.extras, email: c.email });
  const answersBefore = {
    ...ANSWERS,
    ...(c.extras === false ? { extras: [] } : {}),
    ...(c.email ? { contactPreference: "email", email: EMAIL } : {}),
  };
  const estBefore = await estimateText(page);
  const stored0 = await session.total();
  await sendEnabled(page);
  await send(page).click();
  await page.getByTestId("quote-error-summary").waitFor({ timeout: 8000 });
  const first = log[0];
  const fields = JSON.parse(first.body).error?.fields;
  ok(
    first.status === 400 && JSON.stringify(fields) === JSON.stringify(c.fields),
    `${label}: the real Worker answered invalid_input ${JSON.stringify(fields)}`,
  );
  ok((await session.total()) === stored0, `${label}: nothing stored by the refusal`);
  await assertErrorState(page, field, label);

  // Correct it: the refusal for this field goes away, nothing else changes.
  await c.fix(page);
  ok(
    !(await page.locator(`#${FIELD[field].err}`).count()),
    `${label}: correcting the answer clears its error`,
  );
  const all = await collectAll(page);
  ok(
    JSON.stringify(all) === JSON.stringify({ ...all, ...answersBefore }) &&
      Object.keys(answersBefore).every(
        (k) => JSON.stringify(all[k]) === JSON.stringify(answersBefore[k]),
      ),
    `${label}: every answer is preserved${Object.keys(answersBefore)
      .filter((k) => JSON.stringify(all[k]) !== JSON.stringify(answersBefore[k]))
      .map((k) => ` (CHANGED ${k}: ${JSON.stringify(all[k])})`)
      .join("")}`,
  );
  ok((await estimateText(page)) === estBefore, `${label}: the estimate is unchanged`);
  await sendEnabled(page);
  await send(page).click();
  await page.getByTestId("quote-success").waitFor({ timeout: 8000 });
  ok(
    (await session.total()) === stored0 + 1,
    `${label}: exactly one inquiry stored after the retry`,
  );
  const a = log[0].sent;
  const b = log[1].sent;
  ok(
    log.length === 2 &&
      log[1].status === 201 &&
      b.submissionId === a.submissionId &&
      b.pricingVersion === a.pricingVersion &&
      JSON.stringify(b.estimateSeen) === JSON.stringify(a.estimateSeen),
    `${label}: retry used the same submission id, pricing version and estimate (201)`,
  );
  ok(
    errors.length === 0,
    `${label}: no page errors${errors.length ? " " + errors.join("; ") : ""}`,
  );
  await page.close();
}

/** Several refusals across steps: earliest step first, summary links work, later refusals survive Continue. */
async function runMulti(browser, vp, session) {
  const label = `${vp.width}px multi`;
  const { page, log } = await openPage(session.ctx, (i) => {
    i.vehicle = "bike";
    i.zip = "1234";
    i.notes = "n".repeat(1501);
  });
  await fillAll(page);
  const stored0 = await session.total();
  await sendEnabled(page);
  await send(page).click();
  await page.getByTestId("quote-error-summary").waitFor({ timeout: 8000 });
  ok(
    new Set(JSON.parse(log[0].body).error.fields).size === 3,
    `${label}: the Worker named three fields`,
  );
  await assertErrorState(page, "vehicle", `${label} (earliest step)`, { summaryFirst: true });
  const links = await page.getByTestId("quote-error-summary").getByRole("link").allInnerTexts();
  ok(
    links.length === 3 &&
      /^Vehicle type:/.test(links[0]) &&
      /^ZIP code:/.test(links[1]) &&
      /^Notes:/.test(links[2]),
    `${label}: summary lists all three in form order`,
  );
  // The summary link for a field on another step goes there and focuses the input.
  await page
    .getByTestId("quote-error-summary")
    .getByRole("link", { name: /^ZIP code:/ })
    .click();
  await onStep(page, 3);
  await page.waitForFunction(() => document.activeElement?.id === "zip");
  ok(true, `${label}: summary link jumps to step 3 and focuses the ZIP input`);
  await assertErrorState(page, "zip", `${label} (via summary link)`);
  await page
    .getByTestId("progress")
    .getByRole("button", { name: /Vehicle/ })
    .click();
  await radio(page, "Car / Sedan / Coupe").check({ force: true });
  await radio(page, "SUV / Crossover").check({ force: true });
  await cont(page);
  await onStep(page, 2);
  await cont(page);
  await onStep(page, 3);
  ok(
    (await page.getByTestId("quote-error-summary").innerText()).includes("ZIP code") &&
      (await page.getByTestId("quote-error-summary").innerText()).includes("Notes"),
    `${label}: later refusals survive going forward`,
  );
  await retype(page.getByLabel(/^ZIP code/), ANSWERS.zip);
  await retype(page.locator("#notes"), ANSWERS.notes);
  ok(
    !(await page.getByTestId("quote-error-summary").count()),
    `${label}: summary disappears when all are corrected`,
  );
  await sendEnabled(page);
  await send(page).click();
  await page.getByTestId("quote-success").waitFor({ timeout: 8000 });
  ok(
    (await session.total()) === stored0 + 1 &&
      log[1].sent.submissionId === log[0].sent.submissionId,
    `${label}: one inquiry stored, same submission id`,
  );
  await page.close();
}

/** 409 pricing_changed: nothing stored, estimate unchanged unless reviewed, then one stored. */
async function runPricing(browser, vp, session, name, mutate) {
  const label = `${vp.width}px ${name}`;
  const { page, log } = await openPage(session.ctx, mutate);
  await fillAll(page);
  const est0 = await estimateText(page);
  const stored0 = await session.total();
  await sendEnabled(page);
  await send(page).click();
  await page.getByTestId("pricing-changed").waitFor({ timeout: 8000 });
  ok(
    log[0].status === 409 && JSON.parse(log[0].body).error.code === "pricing_changed",
    `${label}: the real Worker answered pricing_changed (409)`,
  );
  ok((await session.total()) === stored0, `${label}: nothing stored`);
  ok(
    (await page.getByTestId("quote-error-summary").count()) === 0,
    `${label}: no field error summary for a pricing change`,
  );
  ok(
    (await estimateText(page)) === est0,
    `${label}: the estimate shown is unchanged (the live pricing equals what was shown)`,
  );
  ok(await send(page).isDisabled(), `${label}: sending waits for the customer to review`);
  await axeCheck(page, `${label} pricing-changed state`);
  await page.getByRole("button", { name: /reviewed the updated estimate/ }).click();
  await sendEnabled(page);
  const answers = await readStep(page);
  ok(
    answers.city === ANSWERS.city &&
      answers.zip === ANSWERS.zip &&
      answers.street === ANSWERS.street &&
      answers.lastName === ANSWERS.lastName &&
      answers.contactPreference === ANSWERS.contactPreference &&
      answers.notes === ANSWERS.notes,
    `${label}: answers kept`,
  );
  await send(page).click();
  await page.getByTestId("quote-success").waitFor({ timeout: 8000 });
  ok(
    (await session.total()) === stored0 + 1 &&
      log[1].sent.submissionId === log[0].sent.submissionId,
    `${label}: reviewed retry stores exactly one`,
  );
  await page.close();
}

/**
 * The first send IS stored but the answer is lost on the way back (the connection drops).
 *   mode "unchanged": the customer taps Send again -> the server replays: one inquiry, the original reference.
 *   mode "keep":      the customer edits, resends, is told an earlier version exists, and keeps the earlier request:
 *                     the ORIGINAL answers are replayed -> one inquiry, the original reference.
 *   mode "new":       the customer edits, resends, and deliberately sends the changes as a new request -> two inquiries.
 */
async function runLost(browser, vp, session, mode) {
  const label = `${vp.width}px lost answer, ${mode}`;
  const { page, log } = await openPage(session.ctx, null, { lostResponse: true });
  await fillAll(page);
  const stored0 = await session.total();
  await sendEnabled(page);
  await send(page).click();
  const err = await page
    .getByTestId("submit-error")
    .waitFor({ timeout: 8000 })
    .then(() => page.getByTestId("submit-error").innerText());
  ok(
    /may already have reached Bob/.test(err) && /not be sent twice/.test(err),
    `${label}: the message says the request may already have reached Bob and will not be sent twice`,
  );
  ok(
    (await session.total()) === stored0 + 1,
    `${label}: the first send was stored although the answer was lost`,
  );
  const originalRef = JSON.parse(log[0].body).reference;
  if (mode !== "unchanged") await retype(page.locator("#notes"), "Gate code is 4321");
  await sendEnabled(page);
  await send(page).click();
  if (mode === "unchanged") {
    await page.getByTestId("quote-success").waitFor({ timeout: 8000 });
    ok(
      log[1].status === 200 && log[1].sent.submissionId === log[0].sent.submissionId,
      `${label}: replay answered as a duplicate (200)`,
    );
    ok(
      (await page.getByTestId("success-reference").innerText()).includes(originalRef),
      `${label}: the acknowledgment shows the ORIGINAL reference ${originalRef}`,
    );
    ok((await session.total()) === stored0 + 1, `${label}: still exactly one inquiry`);
  } else {
    await page.getByTestId("earlier-request").waitFor({ timeout: 8000 });
    ok(log[1].status === 409, `${label}: the Worker answered conflict (same id, changed details)`);
    ok(
      !/Q-[A-Z0-9]{8}/.test(log[1].body),
      `${label}: the conflict answer reveals no reference or detail`,
    );
    ok((await session.total()) === stored0 + 1, `${label}: the conflict stored nothing`);
    ok(
      (await page.locator("#notes").inputValue()) === "Gate code is 4321",
      `${label}: the edited answers are still there while the customer decides`,
    );
    if (mode === "keep") {
      await page.getByTestId("keep-earlier").click();
      await page.getByTestId("quote-success").waitFor({ timeout: 8000 });
      ok(
        log[2].sent.submissionId === log[0].sent.submissionId &&
          JSON.stringify(log[2].sent) === JSON.stringify(log[0].sent) &&
          log[2].status === 200,
        `${label}: the ORIGINAL request was replayed under the same id and answered as a duplicate`,
      );
      ok(
        (await page.getByTestId("success-reference").innerText()).includes(originalRef),
        `${label}: the acknowledgment shows the original reference ${originalRef}`,
      );
      ok((await session.total()) === stored0 + 1, `${label}: still exactly one inquiry`);
    } else {
      await page.getByTestId("send-as-new").click();
      await page.getByTestId("separate-request").waitFor();
      await sendEnabled(page);
      await send(page).click();
      await page.getByTestId("quote-success").waitFor({ timeout: 8000 });
      ok(
        log[2].sent.submissionId !== log[0].sent.submissionId && log[2].status === 201,
        `${label}: deliberate: a fresh id was used and the request was stored as a new one`,
      );
      ok(
        !(await page.getByTestId("success-reference").innerText()).includes(originalRef),
        `${label}: the new request has its own reference`,
      );
      ok(
        (await session.total()) === stored0 + 2,
        `${label}: two inquiries, by the customer's explicit choice`,
      );
    }
  }
  await page.close();
}

(async () => {
  if (!OWNER_KEY) {
    console.log("FAIL  set E2E_OWNER_KEY (printed by e2e/local-server.ts as E2E_KEYS owner=...)");
    process.exit(1);
  }
  const browser = await chromium.launch();
  for (const vp of VIEWPORTS) {
    const session = await newSession(browser, vp);
    for (const c of CASES) {
      if (ONLY && !c.name.includes(ONLY)) continue;
      try {
        await runCase(browser, vp, c, session);
      } catch (e) {
        ok(
          false,
          `${vp.width}px ${c.name}: ${String(e.stack).split("\n").slice(0, 3).join(" | ")}`,
        );
      }
    }
    if (!ONLY || ONLY === "multi")
      await runMulti(browser, vp, session).catch((e) =>
        ok(false, `${vp.width}px multi: ${String(e.message).split("\n")[0]}`),
      );
    if (vp.width === 390 && (!ONLY || ONLY === "pricing")) {
      await runPricing(
        browser,
        vp,
        session,
        "pricing_changed (stale version)",
        (i) => (i.pricingVersion = "p1-00000000"),
      ).catch((e) => ok(false, `pricing version: ${String(e.message).split("\n")[0]}`));
      await runPricing(
        browser,
        vp,
        session,
        "pricing_changed (estimate mismatch)",
        (i) => (i.estimateSeen = { subtotalCents: 1, totalCents: null }),
      ).catch((e) => ok(false, `pricing estimate: ${String(e.message).split("\n")[0]}`));
      for (const mode of ["unchanged", "keep", "new"])
        await runLost(browser, vp, session, mode).catch((e) =>
          ok(false, `lost ${mode}: ${String(e.stack).split("\n").slice(0, 2).join(" | ")}`),
        );
    }
    await session.ctx.close();
  }
  await browser.close();
  console.log(failures ? `\n${failures} FAILED` : "\nall passed");
  process.exit(failures ? 1 : 0);
})();
