/* Owner quote flow on a DEMO build (static files; fictional sample data only; nothing is sent anywhere).
 * Run: node e2e/owner-quote-flow.cjs <baseUrl> [outDir]
 * Needs `playwright`; set CHROME=/path/to/chrome and AXE=/path/to/axe.min.js if they are not at the defaults.
 *  - walks: receive inquiry -> review estimate -> prepare quote -> copy message -> record communicated ->
 *    arrange appointment -> complete job, counting taps
 *  - axe at 390 / 320 / 1440 for list, detail, prepare quote, mileage (when the build uses a mileage policy),
 *    arrange appointment
 *  - REC=1 records a webm of the walkthrough in outDir
 * Evidence from this script is local and synthetic. */
const fs = require("fs");
const { chromium } = require(process.env.PW || "playwright");
const base = process.argv[2] ?? "http://localhost:4950";
const out = process.argv[3] ?? "";
const CHROME = process.env.CHROME || undefined;
const AXE = fs.existsSync(process.env.AXE || "") ? fs.readFileSync(process.env.AXE, "utf8") : "";
let failures = 0;
const ok = (c, m) => {
  console.log(`${c ? "PASS" : "FAIL"}  ${m}`);
  if (!c) failures++;
};
const shot = async (page, name, o = {}) => {
  if (!out) return;
  fs.mkdirSync(out, { recursive: true });
  await page.screenshot({ path: `${out}/${name}.png`, ...o });
};
const axe = async (page, label) => {
  if (!AXE) return;
  await page.evaluate(AXE);
  const r = await page.evaluate(() =>
    // eslint-disable-next-line no-undef
    axe
      .run(document, { runOnly: ["wcag2a", "wcag2aa", "wcag21aa"] })
      .then((x) => x.violations.map((v) => `${v.id}:${v.nodes.length}`)),
  );
  ok(r.length === 0, `axe ${label}${r.length ? " -> " + r.join(",") : ""}`);
};
const noOverflow = (page) =>
  page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth);

(async () => {
  const browser = await chromium.launch({ executablePath: CHROME, args: ["--no-sandbox"] });
  const mk = async (w, h, rec) => {
    const ctx = await browser.newContext({
      viewport: { width: w, height: h },
      isMobile: w < 500,
      hasTouch: w < 500,
      reducedMotion: "reduce",
      baseURL: base,
      ...(rec && out
        ? { recordVideo: { dir: out, size: { width: Math.min(w, 390), height: h } } }
        : {}),
    });
    await ctx.grantPermissions(["clipboard-read", "clipboard-write"]).catch(() => {});
    const page = await ctx.newPage();
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    return { ctx, page, errors };
  };

  /* ---- 1. the walkthrough (390 wide), counting taps */
  {
    const { ctx, page, errors } = await mk(390, 844, process.env.REC === "1");
    let taps = 0;
    const tap = async (loc) => {
      taps++;
      await loc.click();
      await page.waitForTimeout(250);
    };
    // Receive: the public form is another agent's work; here a fresh sample inquiry is the "received" one.
    await page.goto("/manager/");
    await page.waitForSelector('[data-testid="new-count"]');
    ok(
      (await page.getByTestId("new-count").textContent()) !== "",
      "home shows New inquiries count",
    );
    await shot(page, "home-390");
    await tap(page.getByTestId("new-count"));
    await page.waitForURL(/filter=new/);
    await page.waitForTimeout(300);
    await shot(page, "inquiry-list-390", { fullPage: false });
    await tap(page.getByRole("link", { name: /Jordan \(sample\)/ }).first());
    await page.waitForSelector('[data-testid="qd-actions"]');
    ok(await noOverflow(page), "detail: no horizontal overflow at 390");
    const order = await page.evaluate(() =>
      [...document.querySelectorAll('[data-testid^="qd-"]')].map((e) =>
        e.getAttribute("data-testid"),
      ),
    );
    ok(
      order[0] === "qd-customer" && order.indexOf("qd-actions") > order.indexOf("qd-contact"),
      "detail starts with the customer and puts contact before the next steps",
    );
    await shot(page, "inquiry-detail-suv-pet-hair-390", { fullPage: true });
    await tap(page.getByTestId("prepare-quote-open"));
    await page.waitForSelector('[data-testid="prepare-quote"]');
    await shot(page, "prepare-quote-390");
    await page.getByLabel(/Your total price/).fill("250");
    await tap(page.getByTestId("save-quote"));
    await page.waitForSelector('[data-testid="quote-message"]');
    await shot(page, "message-actions-390");
    await tap(page.getByTestId("copy-message"));
    ok(
      await page
        .getByText(/Copied|Copying did not work/)
        .first()
        .isVisible(),
      "copy gives feedback (copied or manual fallback)",
    );
    ok(
      (await page.getByTestId("quote-recorded").count()) === 0,
      "copying does not record the quote",
    );
    await tap(page.getByTestId("record-communicated"));
    await page.waitForSelector('[data-testid="quote-recorded"]');
    ok(true, "quote recorded only after the explicit button");
    await tap(page.getByTestId("arrange-from-quote"));
    await page.waitForSelector("#ap-price");
    ok(
      (await page.locator("#ap-price").inputValue()) === "250",
      "appointment price prefilled from the communicated quote",
    );
    await shot(page, "appointment-conversion-390");
    await page.locator("#ap-date").fill("2026-12-20");
    await page.locator("#ap-start").fill("13:00");
    await tap(page.getByRole("button", { name: /Save appointment/ }));
    await page.waitForTimeout(500);
    ok((await page.getByText(/Appointment saved/).count()) > 0, "appointment saved");
    await tap(page.getByRole("button", { name: /Done|Close/ }).first());
    await page.waitForTimeout(300);
    // The appointment is in the future: the record offers View appointment, and completing it is a deliberate,
    // confirmed step in the detail ("Complete job early"), never a one-tap button.
    await tap(page.getByTestId("view-appointment"));
    ok(
      (await page.getByRole("button", { name: /^Complete job$/ }).count()) === 0,
      "upcoming appointment has no plain Complete job button",
    );
    await tap(page.getByRole("button", { name: /Complete job early/ }));
    await page.waitForSelector('[data-testid="complete-early"]');
    await tap(page.getByLabel(/already done/));
    await page.waitForSelector("#cj-amount");
    ok(
      (await page.locator("#cj-service").inputValue()) !== "",
      "complete job prefills the service",
    );
    ok(
      (await page.locator("#cj-amount").inputValue()) === "",
      "actual amount is blank, not the quote",
    );
    await shot(page, "complete-job-390");
    await tap(page.getByRole("button", { name: /Save job/ }));
    await page.waitForSelector('[data-testid="complete-done"]');
    ok(true, "job completed without an amount");
    await tap(page.getByRole("button", { name: "Done" }));
    console.log(
      `INFO  owner taps from list to completed job (incl. open inquiry, excl. typing): ${taps}`,
    );
    ok(errors.length === 0, `no page errors (${errors.join("; ")})`);
    await ctx.close();
  }

  /* ---- 2. detail variants + pricing guidance screenshots, axe at 390/320/1440 */
  for (const w of [390, 320, 1440]) {
    const { ctx, page } = await mk(w, w === 1440 ? 1000 : 844);
    const t = `${w}`;
    await page.goto("/manager/inquiries/");
    await page.waitForSelector('[data-testid="more-filters"]');
    ok(await noOverflow(page), `${t}: list no overflow`);
    await axe(page, `${t} list`);
    if (w === 390) await shot(page, "inquiry-list-390-full", { fullPage: true });
    for (const id of ["q-1042", "q-1045", "q-1041", "q-1048", "q-1047"]) {
      await page.goto(`/manager/inquiries/${id}/`);
      await page.waitForSelector('[data-testid="qd-actions"]');
      ok(await noOverflow(page), `${t}: detail ${id} no overflow`);
      if (id === "q-1042") await axe(page, `${t} detail`);
      if (w === 390) await shot(page, `inquiry-detail-${id}-390`, { fullPage: true });
      if (w === 1440 && id === "q-1047")
        await shot(page, "inquiry-detail-1440", { fullPage: true });
    }
    await page.goto("/manager/inquiries/q-1042/");
    await page.getByTestId("prepare-quote-open").click();
    await page.waitForSelector('[data-testid="prepare-quote"]');
    await page.getByText(/Break the price down/).click();
    await axe(page, `${t} prepare quote`);
    ok(await noOverflow(page), `${t}: prepare quote no overflow`);
    if (await page.locator("#pq-miles").count()) {
      await page.locator("#pq-miles").fill("25");
      await page.waitForSelector('[data-testid="mileage-example"]');
      ok(
        /25 mi one way, 15 included, 10 extra/.test(
          await page.getByTestId("mileage-example").innerText(),
        ),
        `${t}: mileage worked example`,
      );
      await axe(page, `${t} mileage`);
      if (w === 390) {
        await page.getByTestId("mileage-example").scrollIntoViewIfNeeded();
        await shot(page, "mileage-calculation-390");
      }
    }
    await page.keyboard.press("Escape");
    await page.getByTestId("arrange-appointment").click();
    await page.waitForSelector("#ap-price");
    await axe(page, `${t} arrange appointment`);
    ok(await noOverflow(page), `${t}: arrange no overflow`);
    if (w === 1440) {
      await page.keyboard.press("Escape");
      await page.goto("/manager/website/");
      await page.waitForSelector('[data-testid="website-pricing"]');
      await shot(page, "website-pricing-guidance-1440", { fullPage: true });
      await axe(page, `${t} website pricing`);
    }
    await ctx.close();
  }

  await browser.close();
  console.log(failures ? `\n${failures} FAILED` : "\nall passed");
  process.exit(failures ? 1 : 0);
})();
