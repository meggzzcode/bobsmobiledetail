/* Public quote flow checks against a built site (demo build by default; works against a live build served by
 * e2e/local-server.ts too: pass --live, which makes the first submit fail once to prove retry/keep-answers).
 *
 *   node e2e/quote-flow.cjs <baseUrl> [--live] [--axe=<path to axe.min.js>] [--shots=<dir>] [--video=<dir>]
 *        [--shots-only=<name,name>] [--tag=<suffix for screenshot names>]
 *
 * Needs `playwright` (not part of the unit-test run). Customer data in this script is fictional. */
const { chromium } = require("playwright");
const { autoOpenMore } = require("./more-details.cjs");
const { execFileSync } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");

const argv = process.argv.slice(2);
const base = argv.find((a) => !a.startsWith("--")) ?? "http://localhost:4900";
const opt = (n) =>
  argv
    .find((a) => a.startsWith(`--${n}=`))
    ?.split("=")
    .slice(1)
    .join("=");
const LIVE = argv.includes("--live");
const AXE = opt("axe");
const SHOTS = opt("shots");
const VIDEO = opt("video");
const TAG = opt("tag") ?? "";
let failures = 0;
const ok = (c, m) => {
  console.log(`${c ? "PASS" : "FAIL"}  ${m}`);
  if (!c) failures++;
};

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

async function shot(page, name, el = "quote-flow") {
  if (!SHOTS) return;
  fs.mkdirSync(SHOTS, { recursive: true });
  // The sticky site header would be stitched into the middle of element screenshots.
  await page.addStyleTag({ content: "header.sticky{position:static!important}" });
  const tmp = path.join(SHOTS, `${name}${TAG}.tmp.png`);
  const out = path.join(SHOTS, `${name}${TAG}.jpg`);
  if (el === "page") await page.screenshot({ path: tmp });
  else await page.getByTestId(el).screenshot({ path: tmp });
  execFileSync("ffmpeg", [
    "-y",
    "-loglevel",
    "error",
    "-i",
    tmp,
    "-vf",
    "scale='min(800,iw)':-2",
    "-q:v",
    "4",
    out,
  ]);
  fs.unlinkSync(tmp);
}

const radio = (p, n) => p.getByRole("radio", { name: n });
const check = (p, n) => p.getByRole("checkbox", { name: n });
const cont = (p) => p.getByRole("button", { name: /Continue/ }).click();
const heading = (p) => p.getByTestId("step-heading");
const noOverflow = (p) =>
  p.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth);

async function pause(page, ms = 450) {
  if (VIDEO) await page.waitForTimeout(ms);
}

/** The whole customer workflow, including changing vehicle, service, extras and ZIP and taking an upgrade. */
async function fullFlow(page, vp) {
  const w = vp.width;
  await page.goto("/request-quote/");
  await page.getByTestId("quote-flow").waitFor();
  await pause(page, 700);
  await shot(page, `01-entry-${w}`, "page");
  await axeCheck(page, `entry ${w}`);
  ok((await heading(page).textContent()) === "Vehicle", `step 1 heading (${w})`);
  ok(
    await page.getByRole("heading", { name: "Get your personalized quote." }).isVisible(),
    "page heading copy",
  );
  ok(
    await page
      .getByText(
        "Tell me a little about your vehicle and what you need. I'll help you find the right detail.",
      )
      .isVisible(),
    "supporting copy",
  );

  // validation failure on step 1
  await cont(page);
  ok(
    await page.getByTestId("quote-error-summary").isVisible(),
    "step 1 shows an error summary when nothing is chosen",
  );
  ok(
    await page.evaluate(() => document.activeElement?.getAttribute("name") === "vehicle"),
    "focus moves to the first invalid field",
  );
  await shot(page, `15-validation-${w}`);
  await axeCheck(page, `step 1 error ${w}`);

  await radio(page, "SUV / Crossover").check({ force: true });
  await page.getByLabel(/^Make and model/).fill("Ford Escape");
  await pause(page);
  await shot(page, `02-vehicle-${w}`);
  await axeCheck(page, `step 1 ${w}`);
  await cont(page);
  await page.waitForFunction(
    () => document.activeElement?.getAttribute("data-testid") === "step-heading",
  );
  ok(
    !(await page.getByText("Tell me a little about your vehicle and what you need.").isVisible()),
    "later steps drop the long supporting copy (compact heading)",
  );
  ok(
    await page.getByRole("heading", { name: "Get your personalized quote." }).isVisible(),
    "compact page heading remains",
  );
  ok((await heading(page).textContent()) === "Service", "focus lands on the step 2 heading");
  ok(
    (await page
      .getByTestId("progress")
      .getByRole("listitem")
      .nth(1)
      .getAttribute("aria-current")) === "step",
    "progress shows step 2",
  );

  // step 2: concerns, condition, recommendation
  await cont(page);
  ok(
    await page.getByTestId("quote-error-summary").isVisible(),
    "step 2 requires concerns and a service",
  );
  await axeCheck(page, `step 2 error ${w}`);
  await check(page, /Exterior dirt/).check({ force: true });
  await check(page, /^Pet hair$/).check({ force: true });
  await pause(page);
  await shot(page, `03-concerns-${w}`);
  await radio(page, "Everyday use").check({ force: true });
  await shot(page, `04-condition-${w}`);
  ok(
    (await page.getByTestId("recommendation").textContent()).includes(
      "may be a good starting point",
    ),
    "recommendation shown, never claims inspection",
  );
  ok(
    (await radio(page, /Thorough Clean/).isChecked()) === false,
    "recommendation does not auto-select",
  );
  await shot(page, `05-recommendation-${w}`);

  // vehicle prices, upgrade
  await radio(page, /Exterior Shine/).check({ force: true });
  await pause(page);
  ok(
    (await page.getByTestId("price-exterior-shine").textContent()).includes("$85"),
    "SUV price shown for Exterior Shine",
  );
  await shot(page, `06-vehicle-prices-${w}`);
  ok(await page.getByTestId("upgrade").isVisible(), "one upgrade suggestion shown");
  await page.getByTestId("upgrade").scrollIntoViewIfNeeded();
  await shot(page, `07-upgrade-${w}`);
  await page.getByRole("button", { name: /Switch to Thorough Clean/ }).click();
  ok(await radio(page, /Thorough Clean/).isChecked(), "accepting the upgrade switches the service");
  ok(!(await page.getByTestId("upgrade").count()), "upgrade is not shown again");

  // extras
  await check(page, /Pet hair removal/).check({ force: true });
  await check(page, /Headlight clarity/).check({ force: true });
  await pause(page);
  await shot(page, `08-extras-${w}`);
  await radio(page, /Interior Refresh/).check({ force: true });
  ok(
    await page.getByTestId("quote-notices").isVisible(),
    "incompatible extras removal message is visible",
  );
  await pause(page, 900);
  await check(page, /Another vehicle needs cleaning/).check({ force: true });
  await check(page, /Regular maintenance visits/).check({ force: true });
  await page.getByText("Also mention to Bob").scrollIntoViewIfNeeded();
  await shot(page, `09-interests-${w}`);
  await axeCheck(page, `step 2 complete ${w}`);

  // change vehicle (back), prices update, choices kept
  await page.getByRole("button", { name: /Back/ }).click();
  await radio(page, "Pickup truck").check({ force: true });
  await cont(page);
  ok(await radio(page, /Interior Refresh/).isChecked(), "service kept after changing the vehicle");
  ok(
    (await page.getByTestId("price-interior-refresh").textContent()).includes("$150"),
    "pickup price shown",
  );
  await pause(page, 700);
  // Not sure vehicle -> personalized, then back to a priced vehicle
  await page.getByRole("button", { name: /Back/ }).click();
  await radio(page, "Other / Not sure").check({ force: true });
  await cont(page);
  ok(
    (await page.getByTestId("price-interior-refresh").textContent()).includes("Personalized"),
    "Other vehicle: personalized quote, no invented price",
  );
  await shot(page, `16-other-vehicle-${w}`);
  await page.getByRole("button", { name: /Back/ }).click();
  await radio(page, "SUV / Crossover").check({ force: true });
  await cont(page);
  await cont(page);
  ok((await heading(page).textContent()) === "Contact", "step 3 reached");

  // step 3
  await page.getByLabel(/^City/).fill("Hiram");
  await page.getByLabel(/^ZIP code/).fill("30141");
  ok(
    (await page.getByLabel(/^ZIP code/).getAttribute("inputmode")) === "numeric",
    "ZIP uses a numeric keyboard",
  );
  await page.getByLabel(/^ZIP code/).fill("30144");
  await page.getByLabel(/^ZIP code/).fill("30141");
  await page.getByTestId("travel-note").scrollIntoViewIfNeeded();
  await pause(page);
  await shot(page, `10-location-${w}`);
  await page.getByRole("button", { name: /When works for you/ }).click();
  await page
    .getByLabel(/^Preferred date/)
    .fill(new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10));
  await page.getByRole("radio", { name: /Afternoon/ }).check({ force: true });
  await page.getByLabel(/^First name/).fill("Sam");
  await page.getByLabel(/^Phone number/).fill("(770) 555-0100");
  ok(
    (await page.getByLabel(/^Phone number/).getAttribute("type")) === "tel",
    "phone uses a tel keyboard",
  );
  await radio(page, "Text").check({ force: true });
  ok(
    await page.getByRole("button", { name: "Add an email (optional)" }).isVisible(),
    "email is collapsed (optional) for Text",
  );
  await page.getByLabel(/^First name/).scrollIntoViewIfNeeded();
  await shot(page, `11-contact-${w}`);
  // email required when Email chosen
  await radio(page, "Email").check({ force: true });
  await page.getByRole("button", { name: "Send my quote request" }).click();
  ok(
    await page.locator("#email-err").isVisible(),
    "email is required when Email is chosen (error tied to the field)",
  );
  ok(
    (await page.locator("#email").getAttribute("aria-describedby")).includes("email-err"),
    "error associated with aria-describedby",
  );
  await shot(page, `17-contact-error-${w}`);
  await axeCheck(page, `step 3 error ${w}`);
  await radio(page, "Text").check({ force: true });
  await page.getByRole("button", { name: /Anything else Bob should know/ }).click();
  await page
    .getByLabel("Anything else Bob should know?", { exact: true })
    .fill("Gate code is not needed.");
  await axeCheck(page, `step 3 ${w}`);
  await page.getByTestId("final-summary").scrollIntoViewIfNeeded();
  await pause(page, 900);
  await shot(page, `12-final-summary-${w}`);
  ok(await noOverflow(page), `no horizontal overflow at ${w}`);

  // submit (live: fail once first, answers kept)
  const send = page.getByRole("button", { name: "Send my quote request" });
  if (LIVE) {
    let first = true;
    await page.route("**/api/inquiries", (route) => {
      if (first) {
        first = false;
        return route.abort();
      }
      return route.continue();
    });
    await page.waitForFunction(() => !document.querySelector("button[type=submit]:disabled"));
    await send.click();
    await page.getByTestId("submit-error").waitFor();
    ok(
      (await page.getByLabel(/^City/).inputValue()) === "Hiram",
      "answers kept after a failed send",
    );
    await shot(page, `18-send-failed-${w}`);
    await axeCheck(page, `send failed ${w}`);
    await page.waitForFunction(() => !document.querySelector("button[type=submit]:disabled"));
  }
  // A double tap: two clicks in the same task must produce one request.
  await page.evaluate(() => {
    const b = [...document.querySelectorAll("button[type=submit]")].find((x) =>
      /Send my quote request/.test(x.textContent),
    );
    b.click();
    b.click();
  });
  await page.getByTestId("quote-success").waitFor();
  const text = await page.getByTestId("quote-success").textContent();
  ok(/Thanks, Sam!/.test(text), "success greets by first name");
  ok(
    /3/.test(text) && (await page.getByTestId("quote-success").getByRole("listitem").count()) === 3,
    "three numbered next steps",
  );
  ok(!/email (was )?sent|confirmed appointment/i.test(text), "no email/appointment claims");
  if (LIVE) ok(/Q-[A-Z0-9]{8}/.test(text), "live success shows the stored reference");
  ok(/Your quote request has been received|demonstration/i.test(text), "success wording");
  ok(
    (await page.evaluate(() => document.activeElement?.tagName)) === "H2",
    "focus moves to the success heading",
  );
  await pause(page, 900);
  await shot(page, `13-success-${w}`);
  await axeCheck(page, `success ${w}`);
  ok(await noOverflow(page), `success has no horizontal overflow at ${w}`);
  ok(
    (
      await page.evaluate(
        () => JSON.stringify(localStorage) + JSON.stringify(sessionStorage) + location.href,
      )
    ).indexOf("Sam") === -1,
    "no personal data in storage or URL",
  );
}

(async () => {
  const browser = await chromium.launch();
  const sizes = [
    { width: 390, height: 844 },
    { width: 320, height: 640 },
    { width: 1440, height: 900 },
  ];
  for (const vp of sizes) {
    const ctx = await browser.newContext({
      viewport: vp,
      baseURL: base,
      ...(VIDEO && vp.width === 1440
        ? { recordVideo: { dir: VIDEO, size: { width: 1280, height: 800 } } }
        : {}),
    });
    if (process.env.E2E_OWNER_KEY) {
      const r = await ctx.request.post("/staging/login", {
        form: { password: process.env.E2E_OWNER_KEY, next: "/" },
        headers: { origin: base },
        maxRedirects: 0,
      });
      ok(r.status() === 303, "staging sign-in succeeds");
    }
    const page = await ctx.newPage();
    await autoOpenMore(page);
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    if (LIVE)
      await page.route("**/turnstile/v0/api.js*", (r) =>
        r.fulfill({
          contentType: "text/javascript",
          body: "let cb;window.turnstile={render(el,o){cb=o.callback;setTimeout(()=>cb('XXXX.DUMMY.TOKEN.XXXX'),30);return 'w1'},reset(){setTimeout(()=>cb('XXXX.DUMMY.TOKEN.XXXX'),30)},remove(){}}",
        }),
      );
    await fullFlow(page, vp);
    ok(
      errors.length === 0,
      `no page errors at ${vp.width}${errors.length ? ": " + errors[0] : ""}`,
    );
    await ctx.close();
  }
  // Service link preselects without forcing; a bad id is ignored.
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, baseURL: base });
  if (process.env.E2E_OWNER_KEY)
    await ctx.request.post("/staging/login", {
      form: { password: process.env.E2E_OWNER_KEY, next: "/" },
      headers: { origin: base },
      maxRedirects: 0,
    });
  const p = await ctx.newPage();
  await autoOpenMore(p);
  await p.goto("/request-quote/?service=exterior-shine&ref=ABCDEFGHJK");
  await radio(p, "Car / Sedan / Coupe").check({ force: true });
  await cont(p);
  ok(await radio(p, /Exterior Shine/).isChecked(), "?service=<id> preselects the service");
  await radio(p, /Interior Refresh/).check({ force: true });
  ok(await radio(p, /Interior Refresh/).isChecked(), "preselected service can be changed");
  await p.goto("/request-quote/?service=bogus");
  await radio(p, "SUV / Crossover").check({ force: true });
  await cont(p);
  ok(
    (await p.getByRole("radio", { checked: true }).count()) === 0,
    "unknown service id is ignored",
  );
  // The sticky mobile bar must not exist on this page
  ok((await p.locator("[data-mobilebar]").count()) === 0, "no sticky mobile bar on the quote page");
  await ctx.close();
  await browser.close();
  console.log(failures ? `\n${failures} FAILED` : "\nAll quote-flow checks passed");
  process.exit(failures ? 1 : 0);
})();
