/* The five customer scenarios of the public quote form (fictional data), run end to end in a real browser, with the
 * real effort per step recorded: taps (button/radio/checkbox presses), typed fields, the height of the step's
 * content and how many phone screens that is. Works against the demo build and the staging-like live build
 * (served by e2e/local-server.ts, E2E_STAGING=1).
 *
 *   node e2e/quote-scenarios.cjs <baseUrl> [--live] [--vp=390x844] [--out=<json file>] [--axe=<axe.min.js>]
 *        [--iphone="iPhone 14"]   (use a Playwright device descriptor instead of --vp; touch + mobile UA)
 *
 *   A busy parent: SUV, interior mess, text only, no email, flexible timing; the one genuinely compatible upgrade
 *     (Interior Refresh -> Thorough Clean, both interior-focused) is offered, declined, and the selection is kept.
 *   B pickup owner: exterior only. The catalogue has no other exterior-focused service, so NO upgrade is offered
 *     and the selection is never switched.
 *   C pet owner: pet hair extra is only added when chosen, email contact.
 *   D ZIP with no known distance: travel is confirmed with the price, no invented charge; "Help me choose" never
 *     names a service for the customer.
 *   E "Help me choose": no price.
 *   F customer changes their mind: edits vehicle, service and timing from the summary; each Edit returns to the
 *     summary in one tap, keeps every other answer and recalculates.
 * Losing the connection, a deliberate second request and every server-rejected field are exercised against the real
 * Worker code in e2e/quote-server-errors.cjs; configured travel (included / flat / ZIP zones) in e2e/quote-travel.cjs.
 */
const { chromium, devices } = require("playwright");
const fs = require("node:fs");

const argv = process.argv.slice(2);
const base = argv.find((a) => !a.startsWith("--")) ?? "http://localhost:5400";
const opt = (n) =>
  argv
    .find((a) => a.startsWith(`--${n}=`))
    ?.split("=")
    .slice(1)
    .join("=");
const LIVE = argv.includes("--live");
const [VW, VH] = (opt("vp") ?? "390x844").split("x").map(Number);
const OUT = opt("out");
const AXE = opt("axe");
const IPHONE = opt("iphone");
let failures = 0;
const ok = (c, m) => {
  console.log(`${c ? "PASS" : "FAIL"}  ${m}`);
  if (!c) failures++;
};

const results = [];
let ipn = 1;

async function axeCheck(page, label) {
  if (!AXE) return;
  // Scrolled content passes under the sticky site header, which axe counts as "obscured": check from the top.
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.addScriptTag({ path: AXE }).catch(() => {});
  const res = await page.evaluate(async () => {
    const r = await window.axe.run(document, {
      runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"] },
    });
    return r.violations.map((v) => `${v.id} (${v.nodes.length}): ${v.nodes[0].target.join(" ")}`);
  });
  ok(res.length === 0, `axe: ${label}${res.length ? " -> " + res.join(" | ") : ""}`);
}

class Run {
  constructor(page, name) {
    this.page = page;
    this.name = name;
    this.steps = {};
    this.cur = "1";
    this.rec(this.cur);
  }
  rec(s) {
    this.steps[s] ??= { taps: 0, typed: 0, height: 0, screens: 0 };
    this.cur = s;
  }
  async tap(loc) {
    this.steps[this.cur].taps++;
    await loc.click({ force: true });
  }
  async choose(loc) {
    this.steps[this.cur].taps++;
    await loc.check({ force: true });
  }
  async type(loc, v) {
    this.steps[this.cur].typed++;
    await loc.fill(v);
  }
  async measure() {
    const m = await this.page.evaluate(() => {
      const f = document.querySelector("#quote-form");
      return { h: Math.round(f.getBoundingClientRect().height), vh: window.innerHeight };
    });
    const st = this.steps[this.cur];
    st.height = Math.max(st.height, m.h);
    st.screens = Math.round((st.height / m.vh) * 10) / 10;
  }
  async next(label = /Continue/) {
    await this.measure();
    await this.tap(this.page.getByRole("button", { name: label }));
  }
}

const radio = (p, n) => p.getByRole("radio", { name: n });
const check = (p, n) => p.getByRole("checkbox", { name: n });
const headingText = (p) => p.getByTestId("step-heading").textContent();
const noOverflow = (p) =>
  p.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth);
const summaryText = (p) => p.getByTestId("final-summary").textContent();

async function stepTo(r, n) {
  const p = r.page;
  await p.waitForFunction(
    (t) => document.querySelector('[data-testid="step-heading"]')?.textContent === t,
    n,
  );
}

async function startAt(r, vehicle) {
  const p = r.page;
  await p.goto("/request-quote/");
  await p.getByTestId("quote-flow").waitFor();
  // The answers stay off until the page's script is running.
  await p.locator("#quote-form fieldset.step-in:enabled").waitFor();
  await r.type(p.getByLabel(/^Street address/), "12 Sample St");
  await r.type(p.getByLabel(/^City/), "Hiram");
  await r.type(p.getByLabel(/^ZIP code/), r.zip ?? "30141");
  await r.next();
  await stepTo(r, "Vehicle");
  await r.choose(radio(p, vehicle));
}

/** Leaves the service step, passes the optional day and time, and arrives at the contact details. */
async function toDetails(r) {
  await r.next();
  await stepTo(r, "Day and time");
  await r.next();
  r.rec("5");
  await stepTo(r, "Your details");
}

async function finish(r, { phone = "(770) 555-0100", pref = "Text", email = "" } = {}) {
  const p = r.page;
  await r.type(p.getByLabel(/^First name/), "Sam");
  await r.type(p.getByLabel(/^Last name/), "Lee");
  await r.type(p.getByLabel(/^Phone number/), phone);
  await r.choose(radio(p, pref));
  if (email) await r.type(p.locator("#email"), email);
  await r.measure();
}

async function submit(r) {
  const p = r.page;
  await p.waitForFunction(() => !document.querySelector("button[type=submit]:disabled"));
  await r.tap(p.getByRole("button", { name: "Book Your Detail" }));
  await p.getByTestId("quote-success").waitFor();
}

const money = (t) => (t.match(/\$[\d,]+/g) ?? []).join(" ");

/* ------------------------------------------------------------------------------ scenarios */
async function scenarioA(page) {
  const r = new Run(page, "A busy parent (SUV, interior, text only)");
  await startAt(r, "SUV / Crossover");
  await r.next();
  r.rec("3");
  await stepTo(r, "Service");
  await r.choose(radio(page, /Interior Refresh/));
  const live = await page.getByTestId("estimate-panel").first().textContent();
  ok(/\$130/.test(live), `A: live estimate shows the SUV Interior Refresh price (${money(live)})`);
  ok(
    (await page.locator('[data-testid="extras"] input:checked').count()) === 0,
    "A: no extra is preselected",
  );
  const upA = page.getByTestId("upgrade");
  ok(await upA.isVisible(), "A: a compatible (same-focus) upgrade is offered");
  const upText = await upA.textContent();
  ok(
    /\$265/.test(upText) && /\$135 more than Interior Refresh \(\$130\)/.test(upText),
    `A: upgrade uses the SUV prices and the honest difference (${money(upText)})`,
  );
  ok(
    /thorough|more/i.test(await upA.locator("h3").textContent()) &&
      !/inside and outside|complete|exterior/i.test(upText),
    "A: the upgrade makes no claim about outside cleaning",
  );
  await r.tap(page.getByRole("button", { name: /No thanks/ }));
  ok(await radio(page, /Interior Refresh/).isChecked(), "A: declining keeps the selection");
  ok(
    !(await page.getByTestId("upgrade").count()),
    "A: the upgrade does not return after declining",
  );
  await toDetails(r);
  await finish(r);
  ok(
    !(await page
      .locator("#email")
      .isVisible()
      .catch(() => false)),
    "A: email field is not prominent for Text (collapsed)",
  );
  const sum = await summaryText(page);
  ok(/Interior Refresh/.test(sum) && /SUV/.test(sum), "A: summary names vehicle and service");
  ok(/Travel\s*Included/.test(sum), "A: a ZIP inside the free distance shows travel included");
  await submit(r);
  // The acknowledgment greets by first name and says the request was received, with the reference.
  const successText = await page.getByTestId("quote-success").textContent();
  ok(
    /Thanks.{0,40}Your booking request has been received\./.test(successText) &&
      (await page.getByTestId("success-reference").isVisible()) &&
      /\S/.test(await page.getByTestId("success-reference").textContent()),
    "A: success",
  );
  if (LIVE) {
    // The request just sent is found again by phone + first + last name, on any device.
    await page.goto("/returning-customer/");
    ok(
      (await page.evaluate(() => localStorage.length)) === 0,
      "A: nothing about the customer is kept in the browser",
    );
    const find = async (lastName) => {
      const form = page.getByRole("form", { name: "Find my last visit" });
      await form.getByLabel("Phone number").fill("770-555-0100");
      await form.getByLabel("First name").fill("sam ");
      await form.getByLabel("Last name").fill(lastName);
      await form.getByRole("button", { name: "Find my last visit" }).click();
    };
    await find("Wrong");
    await page.getByText(/couldn’t match that/).waitFor();
    ok(true, "A: a wrong last name is not matched");
    await find("LEE");
    await page.getByRole("heading", { name: "Welcome back, Sam." }).waitFor();
    const last = await page.getByText(/^Last time:/).textContent();
    ok(/Interior Refresh, SUV/.test(last), `A: returning page knows the last service (${last})`);
    await page.getByRole("button", { name: "Book it again" }).click();
    ok(await radio(page, /Interior Refresh/).isChecked(), "A: one tap picks the service again");
  }
  return r;
}

async function scenarioB(page) {
  const r = new Run(page, "B pickup (exterior, no cross-scope upgrade)");
  await startAt(r, "Pickup truck");
  await r.next();
  r.rec("3");
  await stepTo(r, "Service");
  await r.choose(radio(page, /Exterior Shine/));
  ok(
    !(await page.getByTestId("upgrade").count()),
    "B: no 'more thorough' upgrade is offered: no other exterior-focused service is configured",
  );
  ok(!(await page.getByTestId("coverage-note").count()), "B: nothing is claimed to be missing");
  ok(await radio(page, /Exterior Shine/).isChecked(), "B: the selection is never changed for them");
  ok(
    (await page.getByRole("button", { name: /Switch to/ }).count()) === 0,
    "B: no one-tap switch to a different-scope service",
  );
  const est = await page.getByTestId("estimate-panel").first().textContent();
  ok(
    /\$110/.test(est) && !/\$285/.test(est),
    `B: the estimate is still Exterior Shine for a pickup (${money(est)})`,
  );
  await toDetails(r);
  await finish(r);
  await submit(r);
  return r;
}

async function scenarioC(page) {
  const r = new Run(page, "C pet owner (pet hair + stains, email)");
  await startAt(r, "Car / Sedan / Coupe");
  await r.next();
  r.rec("3");
  await stepTo(r, "Service");
  await r.choose(radio(page, /Interior Refresh/));
  const est = await page.getByTestId("estimate-panel").first().textContent();
  ok(/\$115/.test(est), `C: car Interior Refresh price (${money(est)})`);
  ok(
    (await page.locator('[data-testid="extras"] input:checked').count()) === 0,
    "C: extras are never preselected",
  );
  const before = money(est);
  await r.choose(check(page, /Pet hair removal/));
  const after = money(await page.getByTestId("estimate-panel").first().textContent());
  ok(before !== after, `C: choosing the extra changes the estimate (${before} -> ${after})`);
  await toDetails(r);
  await r.type(page.getByLabel(/^First name/), "Sam");
  await r.type(page.getByLabel(/^Last name/), "Lee");
  await r.type(page.getByLabel(/^Phone number/), "(770) 555-0100");
  await r.choose(radio(page, "Email"));
  await r.tap(page.getByRole("button", { name: "Book Your Detail" }));
  ok(await page.locator("#email-err").isVisible(), "C: email required when Email chosen");
  await r.type(page.locator("#email"), "sam@example.com");
  await r.measure();
  await submit(r);
  return r;
}

async function scenarioD(page) {
  const r = new Run(page, "D ZIP outside the area (travel to be confirmed)");
  r.zip = "99501";
  await startAt(r, "Large SUV / Van");
  await r.next();
  r.rec("3");
  await stepTo(r, "Service");
  await r.choose(radio(page, /Help me choose/));
  ok(
    !(await page.getByTestId("recommendation").count()) &&
      (await radio(page, /Help me choose/).isChecked()),
    "D: Help me choose keeps the choice and names no service for them",
  );
  await r.choose(radio(page, /Thorough Clean/));
  await toDetails(r);
  await finish(r);
  const sum = await summaryText(page);
  ok(
    /Travel\s*(To be confirmed|Confirmed with your price)/.test(sum),
    "D: travel still to be confirmed",
  );
  ok(!/Estimated total/.test(sum), "D: a subtotal is never shown as a final total");
  ok(/Estimated subtotal/i.test(sum), "D: shown as a subtotal");
  ok(
    /This is an estimate\. Travel and your final price come from Bob/.test(sum),
    "D: the note says Bob confirms travel and the final price",
  );
  ok(!/Not a final total/.test(sum), "D: no duplicate disclaimer");
  await submit(r);
  return r;
}

async function scenarioE(page) {
  const r = new Run(page, "E Help me choose (Other vehicle)");
  await startAt(r, "Other / Not sure");
  await r.next();
  r.rec("3");
  await stepTo(r, "Service");
  await r.choose(radio(page, /Help me choose/));
  ok(
    /personalized/i.test(await page.getByTestId("estimate-panel").first().textContent()),
    "E: personalized quote, no price",
  );
  await toDetails(r);
  await finish(r);
  const sum = await summaryText(page);
  // Bob's own per-mile rate is a stated rule, not an estimate, so it is left out of this check.
  const rule = (await page.getByTestId("travel-rule").allTextContents()).join("");
  ok(!/\$\d/.test(sum.replace(rule, "")), "E: no dollar amount invented");
  await submit(r);
  return r;
}

async function scenarioF(page) {
  const r = new Run(page, "F changes their mind (edits from the summary)");
  await startAt(r, "SUV / Crossover");
  await page.getByLabel(/^Make and model/).fill("Ford Escape");
  await r.next();
  r.rec("3");
  await stepTo(r, "Service");
  await r.choose(radio(page, /Interior Refresh/));
  await toDetails(r);
  await finish(r);
  ok(/\$130/.test(await summaryText(page)), "F: summary starts at the SUV price");
  // 29 miles away: 4 miles past the included 25 at $2 each.
  const moveTo = async (z) => {
    await r.tap(page.getByRole("button", { name: "Edit location" }));
    await stepTo(r, "Where's your car?");
    await page.getByLabel(/^ZIP code/).fill(z);
    await r.tap(page.getByTestId("return-to-summary"));
    await stepTo(r, "Your details");
  };
  await moveTo("30303");
  ok(/\$8(?!\d)/.test(await summaryText(page)), "F: a far ZIP shows the travel estimate");
  await moveTo("30141");
  // 1. vehicle
  await r.tap(page.getByRole("button", { name: "Edit vehicle" }));
  await stepTo(r, "Vehicle");
  ok(
    (await page.getByLabel(/^Make and model/).inputValue()) === "Ford Escape",
    "F: make/model is kept when the vehicle is edited",
  );
  await r.choose(radio(page, "Pickup truck"));
  ok(
    (await page.getByLabel(/^Make and model/).inputValue()) === "Ford Escape",
    "F: a make/model never overrides the chosen category",
  );
  await r.tap(page.getByTestId("return-to-summary"));
  await stepTo(r, "Your details");
  let sum = await summaryText(page);
  ok(
    /\$140/.test(sum) && /Pickup truck/.test(sum),
    "F: the estimate follows the new vehicle, one tap back",
  );
  ok((await page.getByLabel(/^Last name/).inputValue()) === "Lee", "F: other answers are kept");
  // 2. service
  await r.tap(page.getByRole("button", { name: "Edit service" }));
  await stepTo(r, "Service");
  await r.choose(radio(page, /Exterior Shine/));
  await r.tap(page.getByTestId("return-to-summary"));
  await stepTo(r, "Your details");
  sum = await summaryText(page);
  ok(/\$110/.test(sum) && /Exterior Shine/.test(sum), "F: the estimate follows the new service");
  // 3. timing
  await r.tap(page.getByRole("button", { name: "Edit timing" }));
  await stepTo(r, "Day and time");
  ok((await headingText(page)) === "Day and time", "F: Edit timing opens the day and time step");
  await r.tap(page.getByTestId("return-to-summary"));
  await stepTo(r, "Your details");
  await r.measure();
  await submit(r);
  return r;
}

(async () => {
  const browser = await chromium.launch();
  const dev = IPHONE ? devices[IPHONE] : null;
  const ctxOpts = dev
    ? { ...dev, baseURL: base }
    : { viewport: { width: VW, height: VH }, baseURL: base };
  for (const fn of [scenarioA, scenarioB, scenarioC, scenarioD, scenarioE, scenarioF]) {
    const ctx = await browser.newContext(ctxOpts);
    if (process.env.E2E_OWNER_KEY) {
      await ctx.request.post("/staging/login", {
        form: { password: process.env.E2E_OWNER_KEY, next: "/" },
        headers: { origin: base },
        maxRedirects: 0,
      });
    }
    const page = await ctx.newPage();
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    if (LIVE) {
      // A unique client address per scenario keeps the Worker's per-IP rate limit out of the way.
      const ip = `10.7.${Math.floor(ipn / 250)}.${ipn++ % 250}`;
      await page.route("**/api/inquiries", (rt) =>
        rt.continue({ headers: { ...rt.request().headers(), "cf-connecting-ip": ip } }),
      );
    }
    if (LIVE)
      await page.route("**/turnstile/v0/api.js*", (rt) =>
        rt.fulfill({
          contentType: "text/javascript",
          body: "let cb;window.turnstile={render(el,o){cb=o.callback;setTimeout(()=>cb('XXXX.DUMMY.TOKEN.XXXX'),30);return 'w1'},reset(){setTimeout(()=>cb('XXXX.DUMMY.TOKEN.XXXX'),30)},remove(){}}",
        }),
      );
    try {
      const r = await fn(page);
      ok(await noOverflow(page), `${r.name}: no horizontal overflow`);
      const total = Object.values(r.steps).reduce(
        (a, s) => ({ taps: a.taps + s.taps, typed: a.typed + s.typed }),
        { taps: 0, typed: 0 },
      );
      results.push({ scenario: r.name, steps: r.steps, ...total });
    } catch (e) {
      ok(false, `${fn.name} threw: ${String(e.message).split("\n")[0]}`);
    }
    ok(errors.length === 0, `${fn.name}: no page errors${errors[0] ? ": " + errors[0] : ""}`);
    await ctx.close();
  }
  await browser.close();
  console.log(`\n${LIVE ? "live" : "demo"} ${dev ? IPHONE : `${VW}x${VH}`}`);
  for (const r of results) {
    const s = Object.entries(r.steps)
      .map(([k, v]) => `s${k}: ${v.taps}t/${v.typed}f ${v.height}px (${v.screens} screens)`)
      .join(" | ");
    console.log(`${r.scenario}: ${r.taps} taps, ${r.typed} typed | ${s}`);
  }
  if (OUT) fs.writeFileSync(OUT, JSON.stringify(results, null, 2));
  console.log(failures ? `\n${failures} FAILED` : "\nAll scenario checks passed");
  process.exit(failures ? 1 : 0);
})();
