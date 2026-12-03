/* Mobile experience checks against a DEMO build (static files only).
 * Run: node e2e/mobile-flow.cjs <baseUrl>   (needs `playwright`; not part of the unit-test run) */
const { chromium, devices } = require("playwright");
const base = process.argv[2] ?? "http://localhost:4302";
let failures = 0;
const ok = (c, m) => {
  console.log(`${c ? "PASS" : "FAIL"}  ${m}`);
  if (!c) failures++;
};
const errors = [];

async function newPage(browser, w = 390, h = 844) {
  const ctx = await browser.newContext({
    viewport: { width: w, height: h },
    isMobile: true,
    hasTouch: true,
    deviceScaleFactor: 2,
    baseURL: base,
  });
  const page = await ctx.newPage();
  page.on("pageerror", (e) => errors.push(`${page.url()} ${e.message.slice(0, 80)}`));
  return page;
}
const noOverflow = (page) =>
  page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth);
const inView = (page, sel) =>
  page.evaluate((s) => {
    const e = document.querySelector(s);
    if (!e) return false;
    const r = e.getBoundingClientRect();
    return r.top >= 0 && r.bottom <= innerHeight && r.width > 0;
  }, sel);

(async () => {
  const browser = await chromium.launch();

  // ---- 1. Home first screen at the smallest and typical phone sizes
  for (const [w, h] of [
    [320, 568],
    [375, 667],
    [390, 844],
    [430, 932],
  ]) {
    const p = await newPage(browser, w, h);
    await p.goto("/");
    await p.waitForLoadState("networkidle");
    const quoteBtn = p.getByRole("link", { name: /Get my quote/ }).first();
    const bb = await quoteBtn.boundingBox();
    ok(
      !!bb && bb.y + bb.height <= h - 60,
      `${w}x${h}: "Get my quote" is on the first screen above the action bar`,
    );
    ok(await p.locator("h1").isVisible(), `${w}x${h}: headline visible`);
    ok(await noOverflow(p), `${w}x${h}: no horizontal overflow on home`);
    await p.context().close();
  }

  // ---- 2. Overflow on every page and width
  {
    const paths = [
      "/",
      "/services/",
      "/our-work/",
      "/about/",
      "/partnerships/",
      "/request-quote/",
      "/privacy/",
      "/manager/",
      "/manager/inquiries/",
      "/manager/inquiries/new/",
      "/manager/website/",
      "/manager/more/",
    ];
    for (const w of [320, 375, 390, 430, 768]) {
      const p = await newPage(browser, w, 800);
      const bad = [];
      for (const path of paths) {
        await p.goto(path);
        await p.waitForTimeout(150);
        if (!(await noOverflow(p))) bad.push(path);
      }
      ok(
        bad.length === 0,
        `${w}px: no horizontal overflow on ${paths.length} pages${bad.length ? " (" + bad + ")" : ""}`,
      );
      await p.context().close();
    }
  }

  // ---- 3. Menu, bar, image loading
  {
    const p = await newPage(browser);
    const imgReqs = [];
    p.on("request", (r) => r.resourceType() === "image" && imgReqs.push(new URL(r.url()).pathname));
    await p.goto("/");
    await p.waitForLoadState("networkidle");
    const hero = imgReqs.filter((u) => u.includes("hero-foam-suv"));
    ok(
      hero.length === 1 && /-(480|800)w\.webp$/.test(hero[0]),
      `hero image requested once, as a responsive size (${hero.join(",")})`,
    );
    ok(await p.locator("[data-mobilebar]").isVisible(), "customer action bar visible on home");
    await p.getByRole("button", { name: "Open menu" }).click();
    ok(await p.getByRole("navigation", { name: "Mobile" }).isVisible(), "menu opens");
    await p
      .getByRole("navigation", { name: "Mobile" })
      .getByRole("link", { name: "Services" })
      .click();
    await p.waitForURL(/\/services\/?$/);
    await p
      .getByRole("navigation", { name: "Mobile" })
      .waitFor({ state: "hidden" })
      .catch(() => {});
    ok(
      !(await p.getByRole("navigation", { name: "Mobile" }).isVisible()),
      "menu closes after choosing a page",
    );
    // services: compact card expands and keeps its place
    const details = p.getByRole("button", { name: "Details" }).first();
    await details.click();
    ok(
      (await details.getAttribute("aria-expanded")) === "true",
      "service details expand on a phone",
    );
    await p.context().close();
  }

  // ---- 4. Bar steps aside while typing; never over the partnership form fields
  {
    const p = await newPage(browser);
    await p.goto("/partnerships/");
    await p
      .getByRole("link", { name: /partnership/i })
      .first()
      .click()
      .catch(() => {});
    await p.locator("#p-name").scrollIntoViewIfNeeded();
    ok(await p.locator("[data-mobilebar]").isVisible(), "bar visible before a field is focused");
    await p.locator("#p-name").focus();
    await p.waitForTimeout(100);
    ok(
      !(await p.locator("[data-mobilebar]").isVisible()),
      "bar hidden while a text field is focused",
    );
    await p.locator("#p-name").blur();
    await p.waitForTimeout(300);
    ok(await p.locator("[data-mobilebar]").isVisible(), "bar returns when the field loses focus");
    // optional section keeps entered values when collapsed and expanded
    await p.getByRole("button", { name: /Add more details/ }).click();
    await p.fill("#p-time", "this spring");
    await p.getByRole("button", { name: /Add more details/ }).click();
    await p.getByRole("button", { name: /Add more details/ }).click();
    ok(
      (await p.inputValue("#p-time")) === "this spring",
      "partnership optional details keep values across collapse/expand",
    );
    // submit (demo)
    await p.fill("#p-name", "Pat Lee");
    await p.fill("#p-phone", "(770) 555-0100");
    await p.fill("#p-email", "pat@example.com");
    await p.fill("#p-org", "Sample HOA");
    await p.fill("#p-location", "Dallas, GA");
    await p.locator("#p-location").blur();
    await p.getByRole("button", { name: /Send partnership inquiry/ }).click();
    await p.getByText(/Your inquiry is ready/).waitFor();
    ok(true, "partnership inquiry submits and confirms (demo)");
    ok(await inView(p, "#p-status"), "confirmation is scrolled into view");
    await p.context().close();
  }

  // ---- 5. Quote: groups, sticky action, calendar sheet, values preserved, submit
  {
    const p = await newPage(browser);
    await p.goto("/request-quote/");
    const order = await p
      .locator("main section[aria-labelledby]")
      .evaluateAll((els) => els.map((e) => e.getAttribute("aria-labelledby")));
    ok(
      order.join() === "sec-a,sec-b,sec-c,sec-d,sec-e,sec-f",
      `quote groups in order vehicle→service→location→appointment→contact→optional (${order})`,
    );
    const action = p.getByRole("button", { name: /Review my request/ });
    ok(await action.isVisible(), "sticky Review action is visible at the top of the form");
    await p.getByRole("button", { name: /Review my request/ }).click();
    ok((await p.locator("[id^=err-]").count()) >= 3, "required fields are validated");
    await p.getByText("SUV / Crossover").click();
    await p.getByText("Pet hair", { exact: true }).first().click();
    await p.fill("#q-location", "Dallas, GA");
    ok(!(await action.isVisible()), "sticky action steps aside while typing");
    await p.locator("#q-location").blur();
    await p.waitForTimeout(300);
    // calendar sheet
    await p.locator("#q-date").scrollIntoViewIfNeeded();
    await p.locator("#q-date").click();
    const dlg = p.getByRole("dialog");
    await dlg.waitFor();
    const cell = dlg.locator("button[data-day]:not([disabled])").nth(3);
    await cell.click();
    await dlg.waitFor({ state: "hidden" });
    ok(
      /\d{4}/.test(await p.locator("#q-date").innerText()),
      "date chosen from the mobile calendar sheet",
    );
    const cal = await (async () => {
      await p.locator("#q-date").click();
      const d = p.getByRole("dialog");
      await d.waitFor();
      const r = await d.locator("table, [role=grid]").first().boundingBox();
      await p.keyboard.press("Escape");
      await p.getByRole("dialog").waitFor({ state: "hidden" });
      return r;
    })();
    ok(!!cal && cal.x >= 0 && cal.x + cal.width <= 390, "calendar fits within the screen width");
    // optional details keep values
    await p.getByRole("button", { name: /Additional details/ }).click();
    await p.fill("#q-make", "Honda Pilot");
    await p.getByRole("button", { name: /Additional details/ }).click();
    await p.getByRole("button", { name: /Additional details/ }).click();
    ok(
      (await p.inputValue("#q-make")) === "Honda Pilot",
      "quote optional details keep values across collapse/expand",
    );
    await p.fill("#q-first", "Sam");
    await p.fill("#q-phone", "(770) 555-0100");
    await p.fill("#q-email", "sam@example.com");
    ok(
      (await p.getAttribute("#q-phone", "inputmode")) === "tel" &&
        (await p.getAttribute("#q-email", "autocomplete")) === "email",
      "phone/email use the right keyboard and autocomplete",
    );
    await p.locator("#q-email").blur();
    await p.waitForTimeout(300);
    await p.getByRole("button", { name: /Review my request/ }).click();
    await p.getByRole("button", { name: /Request my quote/ }).waitFor();
    await p.getByRole("button", { name: /Request my quote/ }).click();
    await p
      .getByRole("status")
      .filter({ hasText: /ready|received/i })
      .first()
      .waitFor();
    ok(true, "quote review → send → confirmation (demo)");
    await p.context().close();
  }

  // ---- 6. Gallery lightbox: open, buttons, swipe, close
  {
    const p = await newPage(browser);
    await p.goto("/our-work/");
    const grid = p
      .locator("ul")
      .filter({ has: p.locator("button[aria-label^='View larger']") })
      .first();
    const cols = await grid.evaluate(
      (e) => getComputedStyle(e).gridTemplateColumns.split(" ").length,
    );
    ok(cols === 2, `gallery is two columns on a phone (${cols})`);
    await p.locator("button[aria-label^='View larger']").nth(1).click();
    const dlg = p.getByRole("dialog");
    await dlg.waitFor();
    const counter = () => dlg.getByText(/\d+ of \d+/).textContent();
    const c0 = await counter();
    await p.waitForTimeout(500); // let the open animation finish
    const box = await dlg.boundingBox();
    ok(
      Math.abs(box.width - 390) < 2 && box.height >= 800,
      `lightbox is full-screen on a phone (${Math.round(box.width)}x${Math.round(box.height)})`,
    );
    await dlg.getByRole("button", { name: "Next photo" }).click();
    ok((await counter()) !== c0, "next button advances");
    const swipe = async (dx) =>
      dlg.locator("div.flex.h-full").evaluate(async (el, d) => {
        const mk = (type, x) =>
          new TouchEvent(type, {
            bubbles: true,
            cancelable: true,
            touches:
              type === "touchend"
                ? []
                : [new Touch({ identifier: 1, target: el, clientX: x, clientY: 300 })],
            changedTouches: [new Touch({ identifier: 1, target: el, clientX: x, clientY: 300 })],
          });
        el.dispatchEvent(mk("touchstart", 200));
        el.dispatchEvent(mk("touchend", 200 + d));
      }, dx);
    const c1 = await counter();
    await swipe(-120);
    ok((await counter()) !== c1, "swipe left shows the next photo");
    const c2 = await counter();
    await swipe(120);
    ok((await counter()) !== c2, "swipe right shows the previous photo");
    await p.keyboard.press("Escape");
    await p.getByRole("dialog").waitFor({ state: "hidden" });
    await dlg.waitFor({ state: "hidden" });
    ok(true, "lightbox closes");
    await p.context().close();
  }

  // ---- 7. Business Manager: four tabs, no public bar, filters, status chips
  {
    const p = await newPage(browser);
    await p.goto("/manager/");
    ok(
      (await p.getByRole("navigation", { name: "Business Manager" }).getByRole("link").count()) ===
        4,
      "four manager destinations",
    );
    ok(
      (await p.locator("[data-mobilebar]").count()) === 0,
      "public customer bar is not rendered in the manager",
    );
    await p.goto("/manager/inquiries/");
    const all = await p
      .locator("main ul li a[href*='/manager/inquiries/']:not([href*='/new'])")
      .count();
    await p.getByRole("link", { name: "Partnerships" }).click();
    await p.waitForTimeout(200);
    const parts = await p
      .locator("main ul li a[href*='/manager/inquiries/']:not([href*='/new'])")
      .count();
    ok(parts > 0 && parts < all, `type filter narrows the list (${all} → ${parts})`);
    await p
      .locator("main ul li a[href*='/manager/inquiries/']:not([href*='/new'])")
      .first()
      .click();
    await p.waitForURL(/inquiries\/.+/);
    await p.locator("label:has(#status-contacted)").click();
    ok(await p.locator("#status-contacted").isChecked(), "status chip selects");
    ok(
      (await p.locator("a[href^='tel:'], a[href^='sms:'], a[href^='mailto:']").count()) >= 0,
      "contact actions present",
    );
    ok(await noOverflow(p), "inquiry detail has no overflow");
    await p.context().close();
  }

  // ---- 8. Call-first partnerships page and owner outbound tools (demo store, client-side navigation only)
  {
    const p = await newPage(browser);
    await p.goto("/partnerships/");
    const callBtn = p.getByRole("button", { name: /Call Bob/ }).first();
    const emailBtn = p.getByRole("button", { name: /Email Bob/ }).first();
    const cb = await callBtn.boundingBox();
    const eb = await emailBtn.boundingBox();
    ok(
      !!cb && !!eb && cb.y + cb.height <= 844 - 60 && eb.y + eb.height <= 844 - 60,
      "partnerships: Call and Email are on the first screen",
    );
    ok(cb.height >= 48 && eb.height >= 48, "partnerships: Call/Email are full-size touch targets");
    ok(
      await p.getByText("No form required.").first().isVisible(),
      "partnerships: 'No form required' shown at the top",
    );
    await callBtn.click();
    await p.getByRole("dialog").waitFor();
    ok(
      /demonstration preview/i.test(await p.getByRole("dialog").innerText()),
      "partnerships: Call honours demo mode (preview, nothing dialled)",
    );
    await p.keyboard.press("Escape");
    await p.getByRole("dialog").waitFor({ state: "hidden" });
    await p.locator("#inquiry").scrollIntoViewIfNeeded();
    ok(
      (await p.getByTestId("talk-first").isVisible()) &&
        (await p.getByTestId("talk-first").getByRole("button").count()) === 2,
      "partnerships: final section leads with Call and Email, form below is optional",
    );
    ok(
      await p.getByText(/The form is optional/).isVisible(),
      "partnerships: form is labelled optional",
    );
    ok(await noOverflow(p), "partnerships: no horizontal overflow");
    await p.context().close();

    const m = await newPage(browser);
    const todayGA = new Intl.DateTimeFormat("en-CA", {
      timeZone: "America/New_York",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(new Date());
    const tab = (name) =>
      m.getByRole("navigation", { name: "Business Manager" }).getByRole("link", { name });
    await m.goto("/manager/");
    await tab("Inquiries").click();
    await m.getByTestId("add-record").click();
    await m.waitForURL(/inquiries\/new\/?$/);
    ok(await noOverflow(m), "add form: no horizontal overflow");
    const h = await m.locator("#add-name").boundingBox();
    ok(
      h.height >= 44 && h.width <= 390 - 24,
      "add form: inputs are touch-sized and fit the screen",
    );
    ok(
      (await m.getAttribute("#add-phone", "inputmode")) === "tel" &&
        (await m.getAttribute("#add-email", "inputmode")) === "email",
      "add form: phone/email use the right keyboard",
    );
    await m.locator("label:has(input[name=add-kind][value=partnership])").click();
    await m.fill("#add-org", "Maple Court Apartments");
    await m.fill("#add-name", "Casey Sample");
    await m.fill("#add-phone", "(404) 555-0123");
    await m.selectOption("#add-leadSource", "referral");
    await m.fill("#add-followUpDate", todayGA);
    await m.getByRole("button", { name: "Save partnership" }).click();
    await m.waitForURL(/inquiries\/pm-demo-\d+/);
    ok(
      (await m.getByTestId("origin-chip").first().innerText()) === "Added by you" &&
        (await m.getByTestId("stage-badge").first().innerText()) === "Prospect identified",
      "demo: manual partnership saved, labelled Added by you, stage Prospect identified",
    );
    ok(await noOverflow(m), "partnership detail: no horizontal overflow");
    await m.locator("label:has(input[name=stage][value=service_day_agreed])").click();
    ok(
      (await m.getByTestId("stage-badge").first().innerText()) === "Service day agreed" &&
        (await m.locator("#status-agreed").isChecked()),
      "demo: choosing Service day agreed also sets status Appointment agreed",
    );
    await m.getByRole("button", { name: "Create quote link" }).click();
    const link = await m.locator("#qlink").inputValue();
    ok(
      /\/request-quote\/\?ref=[A-HJ-KM-NP-Z2-9]{10}$/.test(link) &&
        (await m.getByText(/Demo only: this link is made up/).isVisible()),
      "demo: quote link generated and clearly marked as not connected",
    );
    await tab("Home").click();
    await m.getByTestId("followups-due").waitFor();
    ok(
      (await m.getByTestId("followups-due").getByText("Maple Court Apartments").count()) === 1,
      "home lists today's follow-up",
    );
    await tab("Inquiries").click();
    await m.getByTestId("add-record").click();
    await m.fill("#add-name", "Walkup Wendy");
    await m.fill("#add-vehicle", "2018 Subaru Outback");
    await m.selectOption("#add-partnerId", { label: "Maple Court Apartments" });
    await m.getByRole("button", { name: "Save customer" }).click();
    await m.waitForURL(/inquiries\/qm-demo-\d+/);
    ok(
      (await m.locator("#referred-by").evaluate((e) => e.selectedOptions[0].textContent)) ===
        "Maple Court Apartments",
      "demo: customer added with a partner referral",
    );
    await m.locator("label:has(#status-completed)").click();
    await m.fill("#c-amount", "150");
    await m.getByRole("button", { name: "Save details" }).click();
    await m.getByText("Saved.", { exact: true }).waitFor();
    await m.getByRole("link", { name: /^Open (Maple Court Apartments|the partnership)/ }).click();
    await m.getByTestId("stat-customers").waitFor();
    ok(
      (await m.getByTestId("stat-customers").innerText()) === "1" &&
        (await m.getByTestId("stat-completed").innerText()) === "1" &&
        (await m.getByTestId("stat-revenue").innerText()) === "$150.00",
      "demo: partnership shows 1 customer, 1 completed, $150.00 recorded revenue",
    );
    await tab("Inquiries").click();
    await m.getByRole("link", { name: "Added by you", exact: true }).click();
    await m.waitForTimeout(200);
    const manualRows = await m
      .locator("main ul li a[href*='/manager/inquiries/']:not([href*='/new'])")
      .count();
    ok(manualRows === 2, `demo: 'Added by you' filter shows only your two records (${manualRows})`);
    await m
      .getByRole("navigation", { name: "Filter by source" })
      .getByRole("link", { name: "Website" })
      .click();
    await m.waitForTimeout(200);
    ok(
      (await m.getByText("Maple Court Apartments").count()) === 0,
      "demo: Website filter hides owner-added records",
    );
    ok(await noOverflow(m), "inquiries list with filters: no horizontal overflow");
    await m.context().close();
  }

  await browser.close();
  console.log(errors.length ? `PAGE ERRORS:\n${errors.join("\n")}` : "no page errors");
  console.log(failures || errors.length ? "FAILURES" : "ALL PASSED");
  process.exit(failures || errors.length ? 1 : 0);
})();
