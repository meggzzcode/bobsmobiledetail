/* Public-site fixes (N-01..N-03, N-8, header logo axe): run against the DEMO build.
 * Run: node e2e/header-fixes.cjs <baseUrl>   (e.g. node e2e/pages-server.mjs 4941 .output/public)
 * Needs `playwright`. Set E2E_AXE=/path/to/axe.min.js to also assert 0 axe violations on a few pages. */
const { chromium } = require("playwright");
const fs = require("fs");
const base = process.argv[2] ?? "http://localhost:4890";
const axePath = process.env.E2E_AXE ?? "";
const AXE = axePath && fs.existsSync(axePath) ? fs.readFileSync(axePath, "utf8") : "";
let failures = 0;
const ok = (c, m) => {
  console.log(`${c ? "PASS" : "FAIL"}  ${m}`);
  if (!c) failures++;
};

(async () => {
  const browser = await chromium.launch();

  // N-01: a menu opened before hydration must still be open 1.5 s after React took over.
  {
    const ctx = await browser.newContext({
      viewport: { width: 390, height: 844 },
      isMobile: true,
      hasTouch: true,
      baseURL: base,
    });
    const page = await ctx.newPage();
    const cdp = await ctx.newCDPSession(page);
    await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 });
    await page.goto("/", { waitUntil: "commit" });
    const summary = page.locator("details[data-menu] summary");
    await summary.waitFor({ state: "visible", timeout: 60000 });
    await summary.tap();
    await page.waitForFunction(
      () => {
        const el = document.querySelector("details[data-menu] summary");
        return !!el && Object.keys(el).some((k) => k.startsWith("__reactProps"));
      },
      null,
      { timeout: 90000 },
    );
    await page.waitForTimeout(1500);
    ok(
      await page.evaluate(() => document.querySelector("details[data-menu]").open),
      "N-01 menu opened before hydration is still open 1.5 s after hydration",
    );
    await ctx.close();
  }

  // N-02: nothing leaves the viewport at 200% root font size (and 150%).
  for (const w of [320, 390]) {
    const ctx = await browser.newContext({ viewport: { width: w, height: 800 }, baseURL: base });
    const page = await ctx.newPage();
    await page.goto("/");
    await page.addStyleTag({ content: "html{font-size:200% !important}" });
    await page.waitForTimeout(300);
    const m = await page.evaluate(() => {
      const h = document.querySelector("header");
      const hr = h.getBoundingClientRect();
      const s = document.querySelector("details[data-menu] summary").getBoundingClientRect();
      const logo = h.querySelector("a[href='/']").getBoundingClientRect();
      return {
        sw: h.scrollWidth,
        cw: h.clientWidth,
        page: document.documentElement.scrollWidth,
        right: s.right,
        left: s.left,
        logoRight: logo.right,
        hdrRight: hr.right,
      };
    });
    ok(
      m.sw <= m.cw,
      `N-02 header has no horizontal overflow at ${w}px, font-size 200% (${m.sw} <= ${m.cw})`,
    );
    ok(m.logoRight <= w, `N-02 logo inside the viewport at ${w}px, 200%`);
    // Informational: page content below the header may still overflow at 200% (not part of N-02).
    console.log(`INFO  home page scrollWidth at ${w}px, 200%: ${m.page}`);
    ok(
      m.left >= 0 && m.right <= w,
      `N-02 Menu button inside the viewport at ${w}px, 200% (x=${Math.round(m.left)}-${Math.round(m.right)})`,
    );
    await ctx.close();
  }

  // N-03: closing the demo Call dialog returns focus to the button that opened it.
  {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, baseURL: base });
    const page = await ctx.newPage();
    await page.goto("/");
    const call = page.locator("header button[aria-haspopup='dialog']").first();
    // Hydration is deferred on public pages: wait until React owns the button.
    await page.waitForFunction(() => {
      const el = document.querySelector("header button[aria-haspopup='dialog']");
      return !!el && Object.keys(el).some((k) => k.startsWith("__reactProps"));
    });
    await call.focus();
    await page.keyboard.press("Enter");
    await page.getByRole("dialog").waitFor();
    await page.keyboard.press("Escape");
    await page.getByRole("dialog").waitFor({ state: "hidden" });
    ok(
      await call.evaluate((el) => el === document.activeElement),
      "N-03 focus returns to the Call button after Escape",
    );
    // Our Work: All chip target and live count
    await page.goto("/our-work/");
    const all = page.getByRole("link", { name: "All", exact: true });
    if (await all.count()) {
      const b = await all.first().boundingBox();
      ok(
        b.width >= 40 && b.height >= 40,
        `N-04 'All' chip is ${Math.round(b.width)}x${Math.round(b.height)}`,
      );
    }
    await ctx.close();
  }

  // Footer email never breaks mid-word at 1440.
  {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, baseURL: base });
    const page = await ctx.newPage();
    await page.goto("/");
    const h = await page.evaluate(() => {
      const a = document.querySelector(
        "footer a[href^='mailto:'], footer button[aria-haspopup]:has(svg.lucide-mail)",
      );
      if (!a) return null;
      const r = a.getBoundingClientRect();
      return r.height;
    });
    if (h !== null) ok(h <= 48, `N-08 footer email on one line at 1440 (height ${Math.round(h)})`);
    await ctx.close();
  }

  // axe: the header logo link and a few pages.
  if (AXE) {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, baseURL: base });
    const page = await ctx.newPage();
    for (const path of ["/", "/our-work/", "/community/"]) {
      await page.goto(path);
      await page.waitForTimeout(800);
      await page.evaluate(AXE);
      const res = await page.evaluate(() =>
        axe.run(document, { rules: { "color-contrast": { enabled: false } } }),
      );
      ok(
        res.violations.length === 0,
        `axe ${path}: ${res.violations.map((v) => v.id + "x" + v.nodes.length).join(", ") || "0 violations"}`,
      );
    }
    await ctx.close();
  } else console.log("SKIP  axe (set E2E_AXE)");

  await browser.close();
  console.log(failures ? `${failures} FAILED` : "ALL PASSED");
  process.exit(failures ? 1 : 0);
})();
