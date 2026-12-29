/* Behaviour checks for the public quote form on the staging-like LIVE build (real Worker code, in-memory D1,
 * mocked Turnstile): step navigation and scroll/focus, on-screen keyboard viewport, slow network, duplicate taps,
 * failed send + retry, expired Turnstile challenge, disabled submissions. Fictional data only.
 *
 *   E2E_OWNER_KEY=<owner key> node e2e/quote-behaviour.cjs <liveUrl> [--closed=<url of a server with SUBMISSIONS_ENABLED=false>]
 *        [--video=<dir>]
 */
const { chromium, devices } = require("playwright");

const argv = process.argv.slice(2);
const base = argv.find((a) => !a.startsWith("--")) ?? "http://localhost:5401";
const opt = (n) =>
  argv
    .find((a) => a.startsWith(`--${n}=`))
    ?.split("=")
    .slice(1)
    .join("=");
const CLOSED = opt("closed");
const VIDEO = opt("video");
let failures = 0;
const ok = (c, m) => {
  console.log(`${c ? "PASS" : "FAIL"}  ${m}`);
  if (!c) failures++;
};
let ipn = 1;

const TURNSTILE = `
window.__ts={renders:0,resets:0,n:0};
let cb,exp;
function issue(){setTimeout(()=>cb('TOKEN-'+(++window.__ts.n)),30)}
window.turnstile={render(el,o){window.__ts.renders++;cb=o.callback;exp=o['expired-callback'];issue();return 'w1'},reset(){window.__ts.resets++;issue()},remove(){}};
window.__expire=()=>{exp&&exp();setTimeout(()=>cb('TOKEN-'+(++window.__ts.n)),500)};`;

async function open(browser, url, { device, viewport } = {}) {
  const ctx = await browser.newContext({
    ...(device ? devices[device] : { viewport: viewport ?? { width: 390, height: 844 } }),
    baseURL: url,
    ...(VIDEO ? { recordVideo: { dir: VIDEO, size: { width: 390, height: 844 } } } : {}),
  });
  if (process.env.E2E_OWNER_KEY)
    await ctx.request.post("/staging/login", {
      form: { password: process.env.E2E_OWNER_KEY, next: "/" },
      headers: { origin: url },
      maxRedirects: 0,
    });
  const page = await ctx.newPage();
  const ip = `10.8.${Math.floor(ipn / 250)}.${ipn++ % 250}`;
  const posts = [];
  await page.route("**/api/inquiries", (rt) => {
    if (rt.request().method() === "POST") {
      const b = JSON.parse(rt.request().postData() ?? "{}");
      posts.push({ ...b.inquiry, turnstileToken: b.turnstileToken });
    }
    return rt.continue({ headers: { ...rt.request().headers(), "cf-connecting-ip": ip } });
  });
  await page.route("**/turnstile/v0/api.js*", (r) =>
    r.fulfill({ contentType: "text/javascript", body: TURNSTILE }),
  );
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  return { ctx, page, posts, errors };
}

const radio = (p, n) => p.getByRole("radio", { name: n });
const check = (p, n) => p.getByRole("checkbox", { name: n });

/** Step 1 of the booking form: where the car is. */
async function address(page, zip = "30141") {
  await page.getByLabel(/^Street address/).fill("12 Sample St");
  await page.getByLabel(/^City/).fill("Hiram");
  await page.getByLabel(/^ZIP code/).fill(zip);
  await page.getByRole("button", { name: /Continue/ }).click();
}
async function toStep3(page) {
  await page.goto("/request-quote/");
  await address(page);
  await radio(page, "SUV / Crossover").check({ force: true });
  await page.getByRole("button", { name: /Continue/ }).click();
  await radio(page, /Interior Refresh/).check({ force: true });
  await page.getByRole("button", { name: /Continue/ }).click();
  await page.getByRole("button", { name: /Continue/ }).click(); // day and time are optional
  await page.getByTestId("step-heading").filter({ hasText: "Your details" }).waitFor();
}
async function fill3(page) {
  await page.getByLabel(/^First name/).fill("Sam");
  await page.getByLabel(/^Last name/).fill("Lee");
  await page.getByLabel(/^Phone number/).fill("(770) 555-0100");
  await radio(page, "Text").check({ force: true });
}
const sendBtn = (p) => p.getByRole("button", { name: /Book Your Detail|Sending|Try again/ });
const ready = (p) =>
  p.waitForFunction(() => !document.querySelector("button[type=submit]:disabled"));

(async () => {
  const browser = await chromium.launch();

  /* ---- navigation: no animation, focus on the heading, viewport at the step's start, answers kept */
  {
    const { ctx, page } = await open(browser, base);
    await page.goto("/request-quote/");
    ok(
      (await page.evaluate(() => getComputedStyle(document.documentElement).scrollBehavior)) ===
        "auto",
      "no smooth scrolling: step changes jump instantly",
    );
    await address(page);
    await radio(page, "SUV / Crossover").check({ force: true });
    await page.getByRole("button", { name: /Continue/ }).click();
    await page.getByTestId("step-heading").filter({ hasText: "Service" }).waitFor();
    const pos = await page.evaluate(() => {
      const f = document.querySelector('[data-testid="quote-flow"]').getBoundingClientRect();
      const h = document.querySelector('[data-testid="step-heading"]').getBoundingClientRect();
      return {
        flowTop: Math.round(f.top),
        headingVisible: h.top >= 0 && h.bottom <= innerHeight,
        focus: document.activeElement?.getAttribute("data-testid"),
        compactHero: !document.body.innerText.includes("Tell me a little about your vehicle"),
      };
    });
    ok(
      pos.headingVisible && pos.focus === "step-heading",
      `service step: heading visible and focused (${JSON.stringify(pos)})`,
    );
    ok(pos.flowTop >= 0 && pos.flowTop < 200, "step 2: the form starts at the top of the viewport");
    await page.getByRole("button", { name: /Back/ }).click();
    await page.getByTestId("step-heading").filter({ hasText: "Vehicle" }).waitFor();
    await page.getByRole("button", { name: /Back/ }).click();
    await page.getByTestId("step-heading").filter({ hasText: "Where's your car?" }).waitFor();
    const back = await page.evaluate(() => {
      const f = document.querySelector('[data-testid="quote-flow"]').getBoundingClientRect();
      return {
        flowTop: Math.round(f.top),
        full: document.body.innerText.includes("Tell me a little about your vehicle"),
      };
    });
    ok(
      back.flowTop >= 0 && back.flowTop < 200,
      `back to step 1: viewport starts at the form (${back.flowTop}px)`,
    );
    ok(back.full, "step 1 shows the full heading and supporting copy again");
    ok((await page.getByLabel(/^City/).inputValue()) === "Hiram", "answers kept when moving back");
    await ctx.close();
  }

  /* ---- on-screen keyboard: the viewport shrinks while a field is focused (emulated) */
  {
    const { ctx, page } = await open(browser, base, { device: "iPhone 14" });
    await toStep3(page);
    await page.setViewportSize({ width: 390, height: 380 }); // roughly what is left above an iOS keyboard
    await page.getByLabel(/^Phone number/).focus();
    await page.getByLabel(/^Phone number/).click();
    const vis = await page.evaluate(() => {
      const r = document.activeElement.getBoundingClientRect();
      return r.top >= 0 && r.bottom <= innerHeight;
    });
    ok(vis, "keyboard open (380px viewport): the focused phone field stays in view");
    await page.getByLabel(/^Last name/).focus();
    const vis2 = await page.evaluate(() => {
      const r = document.activeElement.getBoundingClientRect();
      return r.top >= 0 && r.bottom <= innerHeight;
    });
    ok(vis2, "keyboard open: the focused last name field stays in view");
    const sticky = await page.evaluate(() => {
      const el = document.querySelector("[data-mobilebar]");
      return !!el;
    });
    ok(!sticky, "no fixed bar covers inputs while the keyboard is open");
    await ctx.close();
  }

  /* ---- slow network + duplicate taps + failure/retry + expired challenge */
  {
    const { ctx, page, posts, errors } = await open(browser, base);
    await toStep3(page);
    await fill3(page);
    await ready(page);
    let n = 0;
    await page.route("**/api/inquiries", async (rt) => {
      n++;
      if (n === 1) {
        // The lost attempt still counts: record it, then drop it.
        const b = JSON.parse(rt.request().postData() ?? "{}");
        posts.push({ ...b.inquiry, turnstileToken: b.turnstileToken });
        return rt.abort();
      }
      await new Promise((r) => setTimeout(r, 2500)); // slow network
      return rt.fallback();
    });
    await sendBtn(page).click();
    await page.getByTestId("submit-error").waitFor();
    ok((await page.getByLabel(/^Last name/).inputValue()) === "Lee", "failed send: answers kept");
    ok(
      (await page.evaluate(() => window.__ts.resets)) >= 1,
      "failed send: Turnstile challenge reset (single-use token)",
    );
    await ready(page);
    ok(
      await page.evaluate(() => !!document.querySelector("button[type=submit]")),
      "failed send: retry is offered",
    );
    // expired challenge: the send button must wait for a fresh token
    await page.evaluate(() => window.__expire());
    ok(
      await page.evaluate(() => document.querySelector("button[type=submit]").disabled),
      "expired challenge: send is disabled until a new token arrives",
    );
    await ready(page);
    // duplicate taps while the slow request is in flight
    await page.evaluate(() => {
      const b = document.querySelector("button[type=submit]");
      b.click();
      b.click();
      b.click();
    });
    await page.getByText("Sending…").waitFor();
    ok(
      await page.evaluate(() => document.querySelector("button[type=submit]").disabled),
      "slow network: button disabled and says Sending",
    );
    await page.getByTestId("quote-success").waitFor({ timeout: 20000 });
    const real = posts.filter((p) => p.submissionId);
    ok(
      real.length === 2,
      `exactly two requests: the lost one and ONE retry despite triple tap (${real.length})`,
    );
    ok(real[0].submissionId === real[1].submissionId, "retry reuses the same submission id");
    ok(real[0].turnstileToken !== real[1].turnstileToken, "retry uses a fresh Turnstile token");
    ok(
      /Q-[A-Z0-9]{8}/.test(await page.getByTestId("quote-success").textContent()),
      "live success shows the stored reference",
    );
    ok(errors.length === 0, "no page errors");
    await ctx.close();
  }

  /* ---- disabled submissions: never a success */
  if (CLOSED) {
    const { ctx, page, errors } = await open(browser, CLOSED);
    await toStep3(page);
    await fill3(page);
    await ready(page);
    await sendBtn(page).click();
    await page.getByTestId("submit-error").waitFor();
    ok(
      !(await page.getByTestId("quote-success").count()),
      "submissions disabled: no success screen",
    );
    ok(
      /call or text|Call Bob|Text Bob/i.test(await page.getByTestId("submit-error").textContent()),
      "submissions disabled: call/text fallback offered",
    );
    ok(
      (await page.getByLabel(/^Last name/).inputValue()) === "Lee",
      "submissions disabled: answers kept",
    );
    ok(errors.length === 0, "no page errors (closed)");
    await ctx.close();
  }

  await browser.close();
  console.log(failures ? `\n${failures} FAILED` : "\nAll behaviour checks passed");
  process.exit(failures ? 1 : 0);
})();
