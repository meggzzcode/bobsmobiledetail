/* Audit evidence for the public quote form: screenshots of each state at 390 and 1440 px and two screen recordings.
 * Fictional data only. Full-size PNG originals go to --png=<dir>, JPEGs (<= 800 px wide) to --jpg=<dir>.
 *
 *   node e2e/quote-evidence.cjs --demo=<url> --zip=<url of a demo build with a fictional ZIP travel policy>
 *        --live=<url of the staging-like live build> --png=<dir> --jpg=<dir> [--video=<dir>] [--part=shots|video]
 *   (E2E_OWNER_KEY is the live server's owner key.)
 */
const { chromium } = require("playwright");
const { autoOpenMore } = require("./more-details.cjs");
const { execFileSync } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");

const argv = process.argv.slice(2);
const opt = (n) =>
  argv
    .find((a) => a.startsWith(`--${n}=`))
    ?.split("=")
    .slice(1)
    .join("=");
const DEMO = opt("demo");
const ZIP = opt("zip");
const LIVE = opt("live");
const PNG = opt("png");
const JPG = opt("jpg");
const VIDEO = opt("video");
const PART = opt("part") ?? "shots";
let ipn = 1;

const radio = (p, n) => p.getByRole("radio", { name: n });
const check = (p, n) => p.getByRole("checkbox", { name: n });
const cont = (p) => p.getByRole("button", { name: /Continue/ }).click();
const onStep = (p, t) => p.getByTestId("step-heading").filter({ hasText: t }).waitFor();
const flowLabel = async (loc) => {
  await loc.evaluate((el) => (el.closest("label") ?? el).scrollIntoView({ block: "center" }));
};
const pick = async (loc) => {
  await flowLabel(loc);
  await loc.check({ force: true });
};

async function newPage(browser, url, vp, { video, live } = {}) {
  const ctx = await browser.newContext({
    viewport: vp,
    baseURL: url,
    ...(video ? { recordVideo: { dir: video, size: vp } } : {}),
  });
  if (live) {
    await ctx.request.post("/staging/login", {
      form: { password: process.env.E2E_OWNER_KEY, next: "/" },
      headers: { origin: url },
      maxRedirects: 0,
    });
  }
  const page = await ctx.newPage();
  await autoOpenMore(page);
  if (live) {
    const ip = `10.6.${Math.floor(ipn / 250)}.${ipn++ % 250}`;
    await page.route("**/api/inquiries", (rt) =>
      rt.continue({ headers: { ...rt.request().headers(), "cf-connecting-ip": ip } }),
    );
    await page.route("**/turnstile/v0/api.js*", (r) =>
      r.fulfill({
        contentType: "text/javascript",
        body: "let cb;window.turnstile={render(el,o){cb=o.callback;setTimeout(()=>cb('XXXX.DUMMY.TOKEN.XXXX'),30);return 'w1'},reset(){setTimeout(()=>cb('XXXX.DUMMY.TOKEN.XXXX'),30)},remove(){}}",
      }),
    );
  }
  return { ctx, page };
}

function makeSnap(page, w, enabled) {
  return async (name, what = "flow") => {
    if (!enabled) return;
    fs.mkdirSync(PNG, { recursive: true });
    fs.mkdirSync(JPG, { recursive: true });
    await page.addStyleTag({ content: "header.sticky{position:static!important}" });
    const png = path.join(PNG, `${name}-${w}.png`);
    if (what === "page") await page.screenshot({ path: png });
    else if (what === "flow") await page.getByTestId("quote-flow").screenshot({ path: png });
    else await page.locator(what).first().screenshot({ path: png });
    execFileSync("ffmpeg", [
      "-y",
      "-loglevel",
      "error",
      "-i",
      png,
      "-vf",
      "scale='min(800,iw)':-2",
      "-q:v",
      "4",
      path.join(JPG, `${name}-${w}.jpg`),
    ]);
  };
}

/** Full customer flow. `snaps` are taken on the page that is passed (demo/zip); video runs pass snap=false. */
async function customerFlow(page, w, { shots, pace }) {
  const snap = makeSnap(page, w, shots);
  const pause = (ms = pace) => (pace ? page.waitForTimeout(ms) : Promise.resolve());
  await page.goto("/request-quote/");
  await page.getByTestId("quote-flow").waitFor();
  await pause(900);
  await snap("01-entry", "page");
  await pick(radio(page, "SUV / Crossover"));
  await page.getByLabel(/^Make and model/).fill("Ford Escape");
  await pause();
  await snap("02-vehicle");
  await cont(page);
  await onStep(page, "Service");
  await pick(check(page, /Exterior dirt/));
  await pick(check(page, /^Pet hair$/));
  await pause();
  await snap("03-concerns", '[data-field="concerns"]');
  await pick(radio(page, "Everyday use"));
  await snap("04-condition", '[data-field="condition"]');
  await pick(radio(page, /Exterior Shine/));
  await pause(900);
  await page.getByTestId("estimate-panel").scrollIntoViewIfNeeded();
  await snap("05-service-estimate");
  await page.getByTestId("upgrade").scrollIntoViewIfNeeded();
  await pause(900);
  await snap("06-upgrade", '[data-testid="upgrade"]');
  await page.getByRole("button", { name: /Switch to Thorough Clean/ }).click();
  await pause(900);
  await pick(check(page, /Pet hair removal/));
  await pause(900);
  await snap("07-extras", '[data-testid="extras"]');
  await snap("07b-extras-estimate", '[data-testid="estimate-panel"]');
  // A price change while looking: a different vehicle type re-prices the same choices.
  await page
    .getByRole("button", { name: /Vehicle/ })
    .first()
    .click();
  await onStep(page, "Vehicle");
  await pick(radio(page, "Pickup truck"));
  await pause(700);
  await cont(page);
  await onStep(page, "Service");
  await page.getByTestId("estimate-panel").scrollIntoViewIfNeeded();
  await pause(1200);
  await cont(page);
  await onStep(page, "Contact");
  await page.getByLabel(/^City/).fill("Hiram");
  const zip = page.getByLabel(/^ZIP code/);
  await zip.fill("30");
  await snap("08a-location-incomplete", "#where-h >> xpath=..");
  await zip.fill("30141");
  await pause(1100);
  await snap("08b-location-zone-a", "#where-h >> xpath=..");
  await zip.fill("30134");
  await pause(1100);
  await snap("08c-location-zone-b", "#where-h >> xpath=..");
  await zip.fill("99501");
  await pause(1100);
  await snap("08d-location-outside", "#where-h >> xpath=..");
  await zip.fill("30134");
  await page.getByLabel(/^First name/).fill("Sam");
  await page.getByLabel(/^Phone number/).fill("(770) 555-0100");
  await pick(radio(page, "Text"));
  await pause();
  await snap("09-contact", "#who-h >> xpath=..");
  await page.getByTestId("final-summary").scrollIntoViewIfNeeded();
  await pause(1500);
  await snap("10-final-summary", '[data-testid="final-summary"]');
  await snap("10b-step3-full");
  return snap;
}

async function errorRecovery(page, w, { shots, pace }) {
  const snap = makeSnap(page, w, shots);
  const pause = (ms = pace) => (pace ? page.waitForTimeout(ms) : Promise.resolve());
  await page.goto("/request-quote/");
  await pick(radio(page, "SUV / Crossover"));
  await cont(page);
  await onStep(page, "Service");
  await pick(check(page, /Dirty interior/));
  await pick(radio(page, /Interior Refresh/));
  await cont(page);
  await onStep(page, "Contact");
  await page.getByLabel(/^City/).fill("Hiram");
  await page.getByLabel(/^ZIP code/).fill("30141");
  await page.getByLabel(/^First name/).fill("Sam");
  await page.getByLabel(/^Phone number/).fill("(770) 555-0100");
  await pick(radio(page, "Text"));
  await pause(900);
  // The Worker itself refuses this request: the browser's own request is altered so the phone is invalid there.
  let first = true;
  await page.route("**/api/inquiries", (rt) => {
    if (first && rt.request().method() === "POST") {
      first = false;
      const b = JSON.parse(rt.request().postData());
      b.inquiry.phone = "12";
      return rt.continue({ postData: JSON.stringify(b) });
    }
    return rt.fallback();
  });
  await page.waitForFunction(() => !document.querySelector("button[type=submit]:disabled"));
  await page.getByRole("button", { name: "Send my quote request" }).click();
  await page.getByTestId("quote-error-summary").waitFor();
  await pause(1500);
  await snap("11-error-recovery");
  await page.getByLabel(/^Phone number/).fill("(770) 555-0123");
  await pause(900);
  await page.waitForFunction(() => !document.querySelector("button[type=submit]:disabled"));
  await page.getByRole("button", { name: "Send my quote request" }).click();
  await page.getByTestId("quote-success").waitFor();
  await pause(1500);
  await snap("12-success");
  await snap("12b-success-viewport", "page");
}

(async () => {
  const browser = await chromium.launch();
  if (PART === "shots") {
    for (const vp of [
      { width: 390, height: 844 },
      { width: 1440, height: 900 },
    ]) {
      // Steps 1-2 on the plain demo build; the location step on the build with a fictional ZIP policy.
      const a = await newPage(browser, ZIP, vp);
      await customerFlow(a.page, vp.width, { shots: true, pace: 0 });
      await a.ctx.close();
      const b = await newPage(browser, LIVE, vp, { live: true });
      await errorRecovery(b.page, vp.width, { shots: true, pace: 0 });
      await b.ctx.close();
    }
  } else {
    fs.mkdirSync(VIDEO, { recursive: true });
    const vp = { width: 390, height: 844 };
    const a = await newPage(browser, ZIP, vp, { video: path.join(VIDEO, "flow") });
    await customerFlow(a.page, 390, { shots: false, pace: 700 });
    await a.page.waitForTimeout(800);
    await a.ctx.close();
    const b = await newPage(browser, LIVE, vp, { live: true, video: path.join(VIDEO, "recovery") });
    await errorRecovery(b.page, 390, { shots: false, pace: 700 });
    await b.ctx.close();
  }
  await browser.close();
  console.log("evidence done");
})();
