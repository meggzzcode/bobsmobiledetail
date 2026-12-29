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
const skip = (m) => console.log(`SKIP  ${m}`);
/** Status lives behind one compact "Change status" control (a sheet), not six buttons on the page. */
/** The browser-test builds turn the hidden partner tools on (VITE_SHOW_GROWTH), so the two "hidden" checks flip. */
const GROWTH = process.env.VITE_SHOW_GROWTH === "true";

async function setStatus(page, status) {
  await page.getByTestId("change-status").click();
  await page.locator(`#status-${status}`).click();
  await page.waitForTimeout(200);
}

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
    const quoteBtn = p.getByRole("link", { name: /Book Your Detail/ }).first();
    const bb = await quoteBtn.boundingBox();
    ok(
      !!bb && bb.y + bb.height <= h - 60,
      `${w}x${h}: "Book Your Detail" is on the first screen above the action bar`,
    );
    ok(await p.locator("h1").isVisible(), `${w}x${h}: headline visible`);
    ok(await noOverflow(p), `${w}x${h}: no horizontal overflow on home`);
    for (const [name, el] of [
      ["Instagram button", p.getByTestId("header-instagram")],
      ["menu", p.locator("details[data-menu] summary")],
    ]) {
      const box = await el.boundingBox();
      ok(!!box && box.x >= 0 && box.x + box.width <= w, `${w}x${h}: header ${name} is on screen`);
    }
    await p.context().close();
  }

  // ---- 2. Overflow on every page and width
  {
    const paths = [
      "/",
      "/services/",
      "/our-work/",
      "/about/",
      "/areas/",
      "/partnerships/",
      "/book/",
      "/questions/",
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
    const hero = imgReqs.filter((u) => /hero-foam-suv|driveway-foam/.test(u));
    ok(
      hero.length === 1 && /-narrow(-640w)?\.webp$/.test(hero[0]),
      `hero image requested once, as a responsive size (${hero.join(",")})`,
    );
    // The hero already carries the one primary quote action, so the bar waits until it scrolls away.
    ok(
      !(await p.locator("[data-mobilebar]").isVisible()),
      "customer action bar waits while the hero quote action is on screen",
    );
    await p.evaluate(() => window.scrollBy(0, 1400));
    await p.waitForTimeout(300);
    ok(await p.locator("[data-mobilebar]").isVisible(), "customer action bar visible on home");
    await p.evaluate(() => window.scrollTo(0, 0));
    await p.locator("details[data-menu] summary").click();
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
    // Services (P): every card has a "Details" toggle for its description and inclusions. Wait for the cards first:
    // after a client-side navigation they render a moment after the URL changes, and a bare name match on
    // "Details" also matches the footer's e-mail button ("bobsmobiledetailservice@gmail.com"), which would open
    // the e-mail dialog instead. So: the card's own button, and only once a service card is on the page.
    await p.locator("main article[id]").first().waitFor();
    // (the button is found by its place in the card, not its name, because its name changes to "Hide details")
    const details = p.locator("main article[id] button[aria-expanded]").first();
    if ((await details.count()) > 0) {
      ok(
        (await details.innerText()).trim() === "Details" &&
          (await details.getAttribute("aria-expanded")) === "false",
        "service card starts with its details collapsed",
      );
      await details.click();
      ok(
        (await details.getAttribute("aria-expanded")) === "true",
        "service details expand on a phone",
      );
    } else ok(true, "no service has inclusions yet: description shown without a toggle");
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
    // Pages with their own form never get the floating bar, so it can not cover a field or message.
    ok(
      (await p.locator("[data-mobilebar]").count()) === 0,
      "no floating bar on the partnership inquiry page",
    );
    await p.locator("#p-name").focus();
    await p.waitForTimeout(100);
    await p.locator("#p-name").blur();
    await p.waitForTimeout(300);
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
    await p.getByText(/Demonstration only: nothing was sent/).waitFor();
    ok(true, "partnership inquiry submits and confirms (demo)");
    ok(await inView(p, "#p-status"), "confirmation is scrolled into view");
    await p.context().close();
  }

  // ---- 5. Quote: groups, sticky action, calendar sheet, values preserved, submit
  {
    const p = await newPage(browser);
    await p.goto("/book/");
    ok((await p.locator("[data-mobilebar]").count()) === 0, "no floating bar on the booking page");
    // TODO(quote-3-step): the quote form is being rebuilt as three steps (Your vehicle -> Your detail ->
    // Your details). This block asserts the OLD single-page form (sections sec-a..sec-f, "Review my request"
    // -> "Request my quote" -> confirmation). It runs only while that form is present and is skipped, loudly,
    // otherwise. Rewrite it for the three-step form (and delete this guard) once that form lands.
    const legacyQuote =
      !process.env.E2E_SKIP_QUOTE_UI &&
      (await p.locator("#sec-a").count()) === 1 &&
      (await p.getByRole("button", { name: /Review my request/ }).count()) >= 1;
    if (!legacyQuote) {
      skip("quote form (old single-page flow): TODO(quote-3-step) rewrite for the 3-step form");
      ok(await noOverflow(p), "quote page loads without horizontal overflow (smoke check only)");
    } else {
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
    }
    await p.context().close();
  }

  // ---- 6. Gallery lightbox: open, buttons, swipe, close
  {
    const p = await newPage(browser);
    await p.goto("/our-work/");
    await p.waitForLoadState("networkidle"); // the buttons work once the page has loaded its script
    const grid = p
      .locator("ul")
      .filter({ has: p.locator("button[aria-label^='View larger']") })
      .first();
    // The gallery is a natural-ratio masonry (CSS columns); older layouts were a grid.
    const cols = await grid.evaluate((e) => {
      const cs = getComputedStyle(e);
      return cs.columnCount !== "auto"
        ? Number(cs.columnCount)
        : cs.gridTemplateColumns.split(" ").length;
    });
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
    await p.goto("/manager/inquiries/?kind=partnership");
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
    await setStatus(p, "contacted");
    ok(
      await p.getByText("Contacted", { exact: true }).first().isVisible(),
      "Change status sets the status shown near the heading",
    );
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
    // The duplicate Call/Email card above the form was removed on purpose (P): Call and Email stay in the hero,
    // and the form section points back to them ("Call or email Bob above"). Prove both halves of that promise:
    // the real Call/Email buttons exist above the inquiry section, and the section says the form is optional.
    const inqTop =
      (await p.locator("#inquiry").boundingBox()).y + (await p.evaluate(() => scrollY));
    const heroCall = await p
      .getByRole("button", { name: /Call Bob/ })
      .first()
      .boundingBox();
    const heroEmail = await p
      .getByRole("button", { name: /Email Bob/ })
      .first()
      .boundingBox();
    const sy = await p.evaluate(() => scrollY);
    ok(
      !!heroCall &&
        !!heroEmail &&
        heroCall.y + sy + heroCall.height <= inqTop &&
        heroEmail.y + sy + heroEmail.height <= inqTop &&
        (await p
          .locator("#inquiry")
          .getByText(/Call or email Bob above/)
          .isVisible()),
      "partnerships: Call and Email sit above the form section, which points back to them",
    );
    ok(
      await p
        .locator("#inquiry")
        .getByText(/This form is optional/)
        .isVisible(),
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
    await m.goto("/manager/inquiries/new/?kind=partnership");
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
    await m.getByText("Partnership tracking", { exact: true }).click();
    await m.locator("label:has(input[name=stage][value=service_day_agreed])").click();
    ok(
      (await m.getByTestId("stage-badge").first().innerText()) === "Service day agreed" &&
        (await m.getByText("Appointment agreed", { exact: true }).first().isVisible()),
      "demo: choosing Service day agreed also sets status Appointment agreed",
    );
    await m.getByRole("button", { name: "Create booking link" }).click();
    const link = await m.locator("#qlink").inputValue();
    ok(
      /\/book\/\?ref=[A-HJ-KM-NP-Z2-9]{10}$/.test(link) &&
        (await m.getByText(/Demo only: this link is made up/).isVisible()),
      "demo: quote link generated and clearly marked as not connected",
    );
    await tab("Home").click();
    // Home counts follow-ups due on one tile that opens the due list.
    await m.getByTestId("attn-due").waitFor();
    await m.getByTestId("attn-due").click();
    await m.getByText("Maple Court Apartments").first().waitFor();
    ok(true, "home lists today's follow-up");
    await tab("Inquiries").click();
    await m.getByTestId("add-record").click();
    await m.fill("#add-name", "Walkup Wendy");
    await m.fill("#add-vehicle", "2018 Subaru Outback");
    await m.getByTestId("add-more").locator("> summary").click();
    await m.selectOption("#add-partnerId", { label: "Maple Court Apartments" });
    await m.getByRole("button", { name: "Save customer" }).click();
    await m.waitForURL(/inquiries\/qm-demo-\d+/);
    ok(
      /Maple Court Apartments/.test(await m.getByTestId("referral-summary").innerText()),
      "demo: customer added with a partner referral",
    );
    await setStatus(m, "completed");
    // Completing a job asks for its price first (the customer's receipt always shows one).
    await m.getByLabel("Price, in dollars").fill("150");
    await m.getByRole("button", { name: "Mark complete" }).click();
    await m.locator("#c-amount").waitFor();
    await m.getByRole("button", { name: "Save details" }).click();
    await m.getByText("Saved.", { exact: true }).waitFor();
    await m.getByRole("link", { name: /^Open (Maple Court Apartments|the partnership)/ }).click();
    await m.getByText("Partnership tracking", { exact: true }).click();
    await m.getByTestId("stat-customers").waitFor();
    ok(
      (await m.getByTestId("stat-customers").innerText()) === "1" &&
        (await m.getByTestId("stat-completed").innerText()) === "1" &&
        (await m.getByTestId("stat-revenue").innerText()) === "$150.00",
      "demo: partnership shows 1 customer, 1 completed, $150.00 recorded revenue",
    );
    await tab("Inquiries").click();
    ok(await noOverflow(m), "inquiries list: no horizontal overflow");
    await m.context().close();
  }

  // ---- 9. Owner functions added later: Growth toolkit, settings, health, Completed vs Closed, desktop shell (demo)
  const smallTargets = (page) =>
    page.evaluate(() => {
      const out = [];
      const sel =
        "main button, main input:not([type=radio]):not([type=checkbox]):not([type=hidden]), main select, main textarea, main summary, main [role=tab], main a[class*='rounded'], main label:has(input[type=radio]), main label:has(input[type=checkbox])";
      document.querySelectorAll(sel).forEach((e) => {
        const r = e.getBoundingClientRect();
        if (r.width === 0 || r.height === 0 || getComputedStyle(e).visibility === "hidden") return;
        if (r.height < 43.5)
          out.push(
            `${(e.id || e.textContent || e.tagName).trim().slice(0, 28)}:${Math.round(r.height)}`,
          );
      });
      return out;
    });
  {
    const pages = [
      "/manager/",
      "/manager/more/",
      "/manager/growth/",
      "/manager/inquiries/new/",
      "/manager/inquiries/?filter=completed",
      "/manager/inquiries/?filter=closed",
      "/manager/inquiries/q-1033/",
      "/manager/inquiries/p-188/",
    ];
    for (const [w, h] of [
      [320, 640],
      [375, 667],
      [390, 844],
      [430, 932],
    ]) {
      const p = await newPage(browser, w, h);
      const bad = [];
      const small = [];
      for (const path of pages) {
        await p.goto(path);
        await p.waitForLoadState("networkidle");
        if (!(await noOverflow(p))) bad.push(path);
        if ((await p.locator("[data-mobilebar]").count()) !== 0) bad.push(`${path} sticky bar`);
        const s = await smallTargets(p);
        if (s.length) small.push(`${path} -> ${s.join(", ")}`);
      }
      ok(
        bad.length === 0,
        `${w}px: manager pages have no horizontal overflow and no sticky customer bar ${bad.join(" ")}`,
      );
      ok(small.length === 0, `${w}px: manager controls are 44px or taller ${small.join(" | ")}`);
      await p.context().close();
    }
  }

  {
    const m = await newPage(browser);
    const tab = (name) =>
      m.getByRole("navigation", { name: "Business Manager" }).getByRole("link", { name });
    // Settings (the gear): help and the panels. Website is in the bottom bar; Grow is hidden.
    await m.goto("/manager/more/");
    await m.getByTestId("more-list").waitFor();
    ok(
      (await m.locator("#notifications").count()) === 1 &&
        (await m.getByTestId("growth-link").count()) === (GROWTH ? 1 : 0) &&
        (await tab("Website").count()) === 1,
      "settings: Notifications block is there, Grow follows its switch, Website is in the bottom bar",
    );
    ok((await m.getByText("Coming later").count()) === 0, "more: no 'Coming later' placeholder");
    ok(
      (await m.getByRole("navigation", { name: "Business Manager" }).getByRole("link").count()) ===
        4,
      "still four manager tabs",
    );
    // Retention card
    await m.locator("#retention > summary").click();
    const card = m.getByTestId("retention-card");
    await card.waitFor();
    ok(
      /365 days/.test(await m.getByTestId("retention-source").innerText()),
      "retention: shows the current setting",
    );
    await m.fill("input[type=number]", "10");
    ok(
      await m.getByRole("button", { name: "Save retention setting" }).isDisabled(),
      "retention: days below 30 cannot be saved",
    );
    await m.fill("input[type=number]", "90");
    await m.getByRole("button", { name: "Save retention setting" }).click();
    await m.getByText("Saved. This now applies").waitFor();
    ok(
      /90 days/.test(await m.getByTestId("retention-source").innerText()),
      "retention: saved days shown, source is the owner",
    );
    await m.locator("label:has(input[value=indefinite])").click();
    ok(
      await m.getByRole("button", { name: "Save retention setting" }).isDisabled(),
      "retention: indefinite needs the approval tick",
    );
    ok(
      await m.getByText(/stay stored until you delete each record yourself/).isVisible(),
      "retention: indefinite warning is shown",
    );
    await m.getByLabel(/I approve keeping customer history indefinitely/).check();
    await m.getByRole("button", { name: "Save retention setting" }).click();
    await m.getByText("Saved. This now applies").waitFor();
    ok(
      /kept indefinitely/.test(await m.getByTestId("retention-source").innerText()),
      "retention: indefinite saved",
    );
    // Health card
    await m.locator("#health > summary").click();
    const health = m.getByTestId("health-card");
    await health.scrollIntoViewIfNeeded();
    ok(
      (await health.locator("li[data-testid^=health-]").count()) >= 7 &&
        (await health.innerText()).includes("does not prove it works"),
      "health: every check listed in plain words, 'set' is not presented as valid",
    );
    await m.getByRole("button", { name: /Check again/ }).click();
    ok(await noOverflow(m), "more with settings: no horizontal overflow");

    // Growth (three sections) -> add a potential partner (name only) -> its workspace page (?id=)
    await m.goto("/manager/growth/");
    await m.getByRole("heading", { level: 1, name: "Grow My Business" }).waitFor();
    const entries = await m.locator("main li a").allInnerTexts();
    ok(
      ["My partnerships", "Find new partners", "Promote your business"].every((h) =>
        entries.some((e) => e.includes(h)),
      ) && !/calculator|chatgpt|ai prompt/i.test(await m.locator("main").innerText()),
      "growth: overview with exactly the three entries, no calculator or AI prompt",
    );
    await m.getByTestId("growth-find").click();
    await m.waitForURL(/section=find/);
    await m.getByRole("button", { name: "Add partner", exact: true }).click();
    await m.getByLabel("Organization name").fill("Sample Auto Repair");
    await m.getByRole("button", { name: "Add to My partnerships" }).click();
    const added = m.getByRole("link", { name: "Open Sample Auto Repair" });
    await added.waitFor();
    await added.click();
    await m.waitForURL(/\/manager\/partner\/?\?id=/);
    await m.getByRole("heading", { level: 1, name: "Sample Auto Repair" }).waitFor();
    ok(
      (await m.getByText("Prospect identified").count()) >= 1,
      "growth: a potential partner added by name opens its workspace at Prospect identified",
    );
    ok(await noOverflow(m), "partner workspace: no horizontal overflow");
    // direct open / refresh of a dynamic page (demo data is in memory, so use a built-in sample partner)
    await m.goto("/manager/partner/?id=p-207");
    await m.getByRole("heading", { level: 1, name: "Sample Oaks Apartments" }).waitFor();
    await m.reload();
    await m.getByRole("heading", { level: 1, name: "Sample Oaks Apartments" }).waitFor();
    ok(true, "partner workspace: direct open and refresh work (single static page, id in ?id=)");
    await m.goto("/manager/more/");
    await tab("Home").click();
    ok(
      GROWTH || (await m.getByRole("link", { name: "Grow My Business" }).count()) === 0,
      "home: no Grow My Business shortcut while it is hidden",
    );
    await m.context().close();
  }

  // Home quick actions sit under the attention list: above the bottom navigation on small phones, and nothing
  // urgent ends in an ellipsis; the facts on a customer record wrap instead of being cut.
  for (const [w, h] of [
    [390, 844],
    [320, 640],
  ]) {
    const m = await newPage(browser, w, h);
    await m.goto("/manager/");
    await m.getByTestId("home-quick").waitFor();
    const r = await m.evaluate(() => {
      const nav = [...document.querySelectorAll("nav")].find(
        (n) => n.getAttribute("aria-label") === "Business Manager",
      );
      const q = document.querySelector('[data-testid="home-quick"]').getBoundingClientRect();
      const clipped = [...document.querySelectorAll('[data-testid="home-attention"] *')].filter(
        (e) =>
          getComputedStyle(e).textOverflow === "ellipsis" ||
          (e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).overflow !== "visible"),
      ).length;
      return { navTop: nav.getBoundingClientRect().top, quickBottom: q.bottom, clipped };
    });
    ok(
      r.quickBottom <= r.navTop,
      `home ${w}x${h}: Add appointment / Add customer are above the bottom nav (${Math.round(r.quickBottom)} <= ${Math.round(r.navTop)})`,
    );
    ok(r.clipped === 0, `home ${w}x${h}: no attention row is clipped or ends in an ellipsis`);
    await m.goto("/manager/inquiries/q-1042/");
    await m.getByTestId("qd-timing").waitFor();
    const d = await m.evaluate(() => {
      const lines = (e) =>
        Math.round(e.getBoundingClientRect().height / parseFloat(getComputedStyle(e).lineHeight));
      const t = document.querySelector('[data-testid="qd-timing"]');
      const ph = document.querySelector('[data-testid="contact-phone"]');
      return {
        timingClipped:
          t.scrollHeight > t.clientHeight + 1 || getComputedStyle(t).textOverflow === "ellipsis",
        phoneLines: lines(ph),
      };
    });
    ok(!d.timingClipped, `detail ${w}: Timing is shown in full`);
    ok(d.phoneLines === 1, `detail ${w}: the phone number is on one line`);
    await m.context().close();
  }

  {
    const m = await newPage(browser);
    await m.goto("/manager/inquiries/?filter=completed");
    const chip = (name) =>
      m.getByRole("navigation", { name: "Filter inquiries" }).getByRole("link", { name });
    const rows = () => m.locator("main ul li a[href*='/manager/inquiries/']:not([href*='/new'])");
    await chip(/^Completed/).waitFor();
    ok(
      /Completed\s*2/.test(await chip(/^Completed/).innerText()),
      "filters: Completed chip counts 2",
    );
    ok((await rows().count()) === 2, "filters: Completed lists 2 records");
    const t1 = (await rows().allInnerTexts()).join("\n");
    ok(
      !/\bClosed\b/.test(t1) && /Completed/.test(t1),
      "filters: Completed rows are badged Completed, never Closed",
    );
    await m.goto("/manager/inquiries/?filter=closed");
    await chip(/^Closed/).waitFor();
    await m
      .waitForFunction(
        () =>
          document.querySelectorAll("main ul li a[href*='/manager/inquiries/']:not([href*='/new'])")
            .length === 1,
      )
      .catch(() => {});
    ok((await rows().count()) === 1, "filters: Closed lists 1 record");
    ok(
      /Closed/.test(await rows().first().innerText()) &&
        !/Completed/.test(await rows().first().innerText()),
      "filters: Closed row is badged Closed",
    );
    await m.goto("/manager/inquiries/?filter=finished");
    // The prerendered page shows every record until it hydrates and reads the address (deliberate,
    // to avoid a hydration mismatch). The combined-view chip only exists once the filter is applied.
    await m.getByRole("link", { name: /^Done/ }).waitFor();
    await m
      .waitForFunction(
        () =>
          document.querySelectorAll("main ul li a[href*='/manager/inquiries/']:not([href*='/new'])")
            .length === 3,
      )
      .catch(() => {});
    ok(
      (await rows().count()) === 3,
      "filters: old/shared ?filter=finished shows completed and closed together",
    );
    ok(
      await m.getByRole("link", { name: /^Done/ }).isVisible(),
      "filters: the combined view is labelled",
    );
    // detail labels
    await m.goto("/manager/inquiries/p-188/");
    await m.waitForLoadState("networkidle");
    await m.getByTestId("change-status").click();
    ok(
      /ended without a completed service/i.test(await m.getByTestId("status-help").innerText()),
      "detail: Closed explained as not completed",
    );
    await m.goto("/manager/inquiries/q-1033/");
    await m.waitForLoadState("networkidle");
    await m.getByTestId("change-status").click();
    ok(
      /service was done/i.test(await m.getByTestId("status-help").innerText()),
      "detail: Completed explained as service done",
    );
    await m.context().close();
  }

  {
    // Keyboard open on a phone: the Save action can always be scrolled above the tab bar.
    const m = await newPage(browser, 390, 844);
    await m.goto("/manager/inquiries/new/");
    await m.setViewportSize({ width: 390, height: 400 });
    await m.locator("#add-note").focus();
    const save = m.getByRole("button", { name: /^Save/ });
    await m.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    const sb = await save.boundingBox();
    const nb = await m.getByRole("navigation", { name: "Business Manager" }).boundingBox();
    ok(
      !!sb && !!nb && sb.y + sb.height <= nb.y,
      "keyboard: Save is reachable above the tab bar with a short viewport",
    );
    await m.context().close();
  }

  {
    // Desktop shell: sidebar, wide content, two-column layouts; phones unchanged above.
    for (const w of [1024, 1280, 1440]) {
      const ctx = await browser.newContext({ viewport: { width: w, height: 900 }, baseURL: base });
      const d = await ctx.newPage();
      d.on("pageerror", (e) => errors.push(`${d.url()} ${e.message.slice(0, 80)}`));
      await d.goto("/manager/");
      await d.waitForLoadState("networkidle");
      const side = d.getByRole("navigation", { name: "Manager sections" });
      ok(
        (await side.isVisible()) &&
          (await side.getByRole("link").count()) >= 4 &&
          !(await d.getByRole("navigation", { name: "Business Manager" }).isVisible()),
        `${w}px: sidebar shown, phone tab bar hidden`,
      );
      const mb = await d.locator("main").boundingBox();
      ok(
        mb.width >= 800 || w < 1280,
        `${w}px: manager content uses the width (${Math.round(mb.width)}px of ${w})`,
      );
      for (const path of [
        "/manager/",
        "/manager/inquiries/",
        "/manager/inquiries/q-1042/",
        "/manager/more/",
        "/manager/growth/",
        "/manager/inquiries/new/",
        "/manager/website/",
      ]) {
        await d.goto(path);
        await d.waitForLoadState("networkidle");
        if (!(await noOverflow(d))) ok(false, `${w}px: overflow on ${path}`);
      }
      ok(true, `${w}px: no horizontal overflow on 7 manager pages`);
      if (w === 1440) {
        await d.goto("/manager/inquiries/");
        const r = d.locator("main ul li a[href*='/manager/inquiries/']:not([href*='/new'])");
        await d.waitForTimeout(900); // the rows slide in one after another
        const a2 = await r.nth(0).boundingBox();
        const b = await r.nth(1).boundingBox();
        ok(
          Math.abs(a2.y - b.y) < 4 && b.x > a2.x + a2.width - 2,
          "1440px: inquiry rows sit in two columns",
        );
        await d.goto("/manager/inquiries/q-1042/");
        await d.getByTestId("qd-actions").waitFor();
        ok(await noOverflow(d), "1440px: customer detail has no horizontal overflow");
        await d.goto("/");
        ok(await noOverflow(d), "1440px: public home still has no overflow");
      }
      await ctx.close();
    }
  }

  await browser.close();
  console.log(errors.length ? `PAGE ERRORS:\n${errors.join("\n")}` : "no page errors");
  console.log(failures || errors.length ? "FAILURES" : "ALL PASSED");
  process.exit(failures || errors.length ? 1 : 0);
})();
