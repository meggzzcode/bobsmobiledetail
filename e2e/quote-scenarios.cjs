/* The five customer scenarios of the public quote form (fictional data), run end to end in a real browser, with the
 * real effort per step recorded: taps (button/radio/checkbox presses), typed fields, the height of the step's
 * content and how many phone screens that is. Works against the demo build and the staging-like live build
 * (served by e2e/local-server.ts, E2E_STAGING=1).
 *
 *   node e2e/quote-scenarios.cjs <baseUrl> [--live] [--vp=390x844] [--out=<json file>] [--axe=<axe.min.js>]
 *        [--iphone="iPhone 14"]   (use a Playwright device descriptor instead of --vp; touch + mobile UA)
 *
 *   A busy parent: SUV, interior mess, text only, no email, flexible timing.
 *   B pickup owner: exterior, considers the complete-detail upgrade (and declines it in a second pass).
 *   C pet owner: pet hair + stains, concerns never buy extras, email contact.
 *   D ZIP outside any configured area: travel stays "to be confirmed", no invented charge.
 *   E "Help me choose": no price, Not sure concern.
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
  await r.choose(radio(p, vehicle));
}

async function finish(r, { phone = "(770) 555-0100", pref = "Text", email = "" } = {}) {
  const p = r.page;
  await r.type(p.getByLabel(/^City/), "Hiram");
  await r.type(p.getByLabel(/^ZIP code/), r.zip ?? "30141");
  await r.type(p.getByLabel(/^First name/), "Sam");
  await r.type(p.getByLabel(/^Phone number/), phone);
  await r.choose(radio(p, pref));
  if (email) await r.type(p.locator("#email"), email);
  await r.measure();
}

async function submit(r) {
  const p = r.page;
  await p.waitForFunction(() => !document.querySelector("button[type=submit]:disabled"));
  await r.tap(p.getByRole("button", { name: "Send my quote request" }));
  await p.getByTestId("quote-success").waitFor();
}

const money = (t) => (t.match(/\$[\d,]+/g) ?? []).join(" ");

/* ------------------------------------------------------------------------------ scenarios */
async function scenarioA(page) {
  const r = new Run(page, "A busy parent (SUV, interior, text only)");
  await startAt(r, "SUV / Crossover");
  await r.next();
  r.rec("2");
  await stepTo(r, "Your detail");
  await r.choose(check(page, /Dirty interior/));
  await r.choose(radio(page, /Interior Refresh/));
  const live = await page.getByTestId("estimate-panel").first().textContent();
  ok(/\$145/.test(live), `A: live estimate shows the SUV Interior Refresh price (${money(live)})`);
  ok(
    (await page.locator('[data-testid="extras"] input:checked').count()) === 0,
    "A: no extra is preselected",
  );
  await r.next();
  r.rec("3");
  await stepTo(r, "Your details");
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
  ok(/to be confirmed/i.test(sum), "A: summary says travel is still to be confirmed");
  await submit(r);
  ok(/Thanks, Sam/.test(await page.getByTestId("quote-success").textContent()), "A: success");
  return r;
}

async function scenarioB(page) {
  const r = new Run(page, "B pickup (exterior, considers upgrade)");
  await startAt(r, "Pickup truck");
  await r.next();
  r.rec("2");
  await stepTo(r, "Your detail");
  await r.choose(check(page, /Exterior dirt/));
  await r.choose(radio(page, /Exterior Shine/));
  const up = page.getByTestId("upgrade");
  ok(await up.isVisible(), "B: an upgrade suggestion is shown");
  const t = await up.textContent();
  ok(
    /\$225/.test(t) && /\$130/.test(t) && /\$95/.test(t),
    `B: upgrade uses the pickup prices (${money(t)})`,
  );
  await r.tap(page.getByRole("button", { name: /Switch to Thorough Clean/ }));
  ok(await radio(page, /Thorough Clean/).isChecked(), "B: accepting switches the service");
  // change of mind: choose exterior shine again, upgrade must not nag again
  await r.choose(radio(page, /Exterior Shine/));
  ok(!(await page.getByTestId("upgrade").count()), "B: the upgrade is not suggested again");
  ok(await radio(page, /Exterior Shine/).isChecked(), "B: customer's own choice is kept");
  await r.next();
  r.rec("3");
  await stepTo(r, "Your details");
  await finish(r);
  await submit(r);
  return r;
}

async function scenarioC(page) {
  const r = new Run(page, "C pet owner (pet hair + stains, email)");
  await startAt(r, "Car / Sedan / Coupe");
  await r.next();
  r.rec("2");
  await stepTo(r, "Your detail");
  await r.choose(check(page, /^Pet hair$/));
  await r.choose(check(page, /Stains or spills/));
  await r.choose(radio(page, /Interior Refresh/));
  const est = await page.getByTestId("estimate-panel").first().textContent();
  ok(/\$125/.test(est), `C: car Interior Refresh price (${money(est)})`);
  ok(
    (await page.locator('[data-testid="extras"] input:checked').count()) === 0,
    "C: concerns never buy extras",
  );
  const before = money(est);
  await r.choose(check(page, /Pet hair removal/));
  const after = money(await page.getByTestId("estimate-panel").first().textContent());
  ok(before !== after, `C: choosing the extra changes the estimate (${before} -> ${after})`);
  await r.next();
  r.rec("3");
  await stepTo(r, "Your details");
  await r.type(page.getByLabel(/^City/), "Hiram");
  await r.type(page.getByLabel(/^ZIP code/), "30141");
  await r.type(page.getByLabel(/^First name/), "Sam");
  await r.type(page.getByLabel(/^Phone number/), "(770) 555-0100");
  await r.choose(radio(page, "Email"));
  await r.tap(page.getByRole("button", { name: "Send my quote request" }));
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
  r.rec("2");
  await stepTo(r, "Your detail");
  await r.choose(check(page, /Inside and outside/));
  await r.choose(radio(page, /Thorough Clean/));
  await r.next();
  r.rec("3");
  await stepTo(r, "Your details");
  await finish(r);
  const sum = await summaryText(page);
  ok(/to be confirmed/i.test(sum), "D: travel still to be confirmed");
  ok(!/Estimated total/.test(sum), "D: a subtotal is never shown as a final total");
  ok(/Estimated subtotal|Starting|subtotal/i.test(sum), "D: shown as a subtotal");
  await submit(r);
  return r;
}

async function scenarioE(page) {
  const r = new Run(page, "E Help me choose (Other vehicle)");
  await startAt(r, "Other / Not sure");
  await r.next();
  r.rec("2");
  await stepTo(r, "Your detail");
  await r.choose(check(page, /Not sure/));
  await r.choose(radio(page, /Help me choose/));
  ok(
    /personalized/i.test(await page.getByTestId("estimate-panel").first().textContent()),
    "E: personalized quote, no price",
  );
  await r.next();
  r.rec("3");
  await stepTo(r, "Your details");
  await finish(r);
  const sum = await summaryText(page);
  ok(!/\$\d/.test(sum), "E: no dollar amount invented");
  await submit(r);
  return r;
}

(async () => {
  const browser = await chromium.launch();
  const dev = IPHONE ? devices[IPHONE] : null;
  const ctxOpts = dev
    ? { ...dev, baseURL: base }
    : { viewport: { width: VW, height: VH }, baseURL: base };
  for (const fn of [scenarioA, scenarioB, scenarioC, scenarioD, scenarioE]) {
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
