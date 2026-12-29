/* Package P checks against a DEMO static build. Run: node e2e/public-site-checks.cjs <baseUrl> */
const { chromium } = require("playwright");
const base = process.argv[2] ?? "http://localhost:4942";
let failures = 0;
const ok = (c, m) => {
  console.log(`${c ? "PASS" : "FAIL"}  ${m}`);
  if (!c) failures++;
};
(async () => {
  const browser = await chromium.launch();
  const mk = async (w, h) => {
    const ctx = await browser.newContext({
      viewport: { width: w, height: h },
      isMobile: true,
      hasTouch: true,
      baseURL: base,
    });
    return ctx.newPage();
  };

  // Home hero: everything the first phone screen needs, at two heights.
  for (const [w, h] of [
    [390, 844],
    [390, 560],
    [320, 640],
  ]) {
    const p = await mk(w, h);
    await p.goto("/");
    await p.waitForLoadState("networkidle");
    const vis = async (loc, name) => {
      const b = await loc.first().boundingBox();
      ok(!!b && b.y >= 0 && b.y + b.height <= h, `${w}x${h}: ${name} within first screen`);
      return b;
    };
    await vis(p.getByText("Local mobile car detailing"), "label");
    await vis(p.locator("h1"), "headline");
    await vis(
      p.getByText("Professional interior and exterior detailing, right at your location."),
      "sentence",
    );
    await vis(p.getByText(/Serving Paulding and Cobb counties, GA/), "area line");
    const cta = await vis(
      p.getByRole("link", { name: "Book your detail" }).first(),
      "Book your detail",
    );
    ok(cta.height >= 44, `${w}x${h}: primary button is at least 44px tall (${cta.height})`);
    const call = await vis(
      p.getByRole("button", { name: "Call", exact: true }).first(),
      "Call (demo preview button)",
    );
    ok(call.height >= 44 - 1, `${w}x${h}: Call target >= ~44px`);
    await vis(p.getByRole("button", { name: "Text", exact: true }).first(), "Text");
    await p.context().close();
  }

  // Our Work: lightbox focus open/close/Esc/arrows, short-phone sticky chrome.
  {
    const p = await mk(390, 560);
    await p.goto("/our-work/");
    await p.waitForLoadState("networkidle");
    await p.waitForTimeout(500);
    const sticky = await p.evaluate(() => {
      const g = document.querySelector('[role="group"][aria-label="Filter gallery"]');
      return g ? getComputedStyle(g).position : "none";
    });
    ok(sticky === "static", `390x560: filter bar is not sticky on a short phone (${sticky})`);
    const opener = p.locator("ul button[aria-label^='View larger']").nth(1);
    const label = await opener.getAttribute("aria-label");
    await opener.click();
    const dlg = p.getByRole("dialog");
    await dlg.waitFor();
    ok(
      await p.evaluate(() => document.activeElement?.getAttribute("role") === "dialog"),
      "lightbox opens with focus on the dialog",
    );
    const first = await dlg.getByText(/ of \d+/).textContent();
    await p.keyboard.press("ArrowRight");
    ok(
      (await dlg.getByText(/ of \d+/).textContent()) !== first,
      "ArrowRight moves to the next photo",
    );
    await p.keyboard.press("Escape");
    await dlg.waitFor({ state: "detached" });
    ok(
      await p.evaluate(
        () =>
          document.activeElement?.tagName === "BUTTON" &&
          document.activeElement.getAttribute("aria-label")?.startsWith("View larger"),
      ),
      `Esc closes and focus returns to a gallery photo button (opened: ${label})`,
    );
    await p.context().close();
  }

  // Services / home: price varies note and service-specific quote links.
  {
    const p = await mk(390, 844);
    await p.goto("/services/");
    ok(
      (await p.getByText("Price varies by vehicle").count()) >= 1,
      "services: price varies by vehicle shown (shared pricing config varies)",
    );
    ok(
      (await p.locator('a[href*="service=exterior-shine"]').count()) >= 1,
      "services: quote link keeps the chosen service",
    );
    await p.goto("/");
    ok(
      (await p.getByRole("link", { name: /Book Interior Refresh/ }).count()) >= 1,
      "home: specific quote action per card",
    );
    await p.context().close();
  }

  // Partnerships: required markers, blank submit summary, demo wording.
  {
    const p = await mk(390, 844);
    await p.goto("/partnerships/");
    await p.waitForLoadState("networkidle");
    ok(
      (await p.getByText("(required)").count()) === 5,
      "partnerships: five required fields marked",
    );
    await p.getByRole("button", { name: /Send partnership inquiry/ }).click();
    const sum = p.locator("#p-error-summary");
    await sum.waitFor();
    ok(
      /5 answers need attention/.test(await sum.innerText()),
      "partnerships: blank submit shows an error summary",
    );
    await p.fill("#p-name", "Pat Manager");
    await p.fill("#p-phone", "(770) 555-0123");
    await p.fill("#p-email", "pat@example.com");
    await p.fill("#p-org", "Maple Court");
    await p.fill("#p-location", "Dallas");
    await p.getByRole("button", { name: /Send partnership inquiry/ }).click();
    const st = p.locator("#p-status");
    await st.waitFor();
    ok(
      /Demonstration only: nothing was sent/.test(await st.innerText()),
      "partnerships: demo result does not read as a real success",
    );
    ok(
      await p.evaluate(() => document.activeElement?.id === "p-status"),
      "partnerships: focus moves to the result",
    );
    await p.context().close();
  }

  // Footer / jump-link targets >= 44px.
  {
    const p = await mk(390, 844);
    await p.goto("/services/");
    const small = await p.evaluate(() =>
      [
        ...document.querySelectorAll(
          "footer a, footer button, nav[aria-label='Services on this page'] a",
        ),
      ]
        .map((e) => [e.textContent.trim().slice(0, 20), e.getBoundingClientRect().height])
        .filter(([, h]) => h > 0 && h < 43),
    );
    ok(small.length === 0, `footer and jump links are >= 44px tall ${JSON.stringify(small)}`);
    await p.context().close();
  }

  await browser.close();
  console.log(failures ? `${failures} FAILED` : "ALL PASSED");
  process.exit(failures ? 1 : 0);
})();
