/* C-01: the mobile Menu button must respond on the FIRST tap, even before React hydrates.
 * Run: node e2e/menu-first-tap.cjs <baseUrl>  (static demo build served, e.g. node e2e/pages-server.mjs 4941)
 * Needs `playwright`; not part of the unit-test run. Uses CPU 4x slowdown and ~200 KB/s, 150 ms latency. */
const { chromium } = require("playwright");
const base = process.argv[2] ?? "http://localhost:4941";
let failures = 0;
const ok = (c, m) => {
  console.log(`${c ? "PASS" : "FAIL"}  ${m}`);
  if (!c) failures++;
};
const hydrated = (page) =>
  page.evaluate(() => {
    const el = document.querySelector("details[data-menu] summary");
    return (
      !!el &&
      Object.keys(el).some((k) => k.startsWith("__reactFiber") || k.startsWith("__reactProps"))
    );
  });
const isOpen = (page) => page.evaluate(() => document.querySelector("details[data-menu]").open);

(async () => {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
    baseURL: base,
  });
  const page = await ctx.newPage();
  const cdp = await ctx.newCDPSession(page);
  await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 });
  await cdp.send("Network.enable");
  await cdp.send("Network.emulateNetworkConditions", {
    offline: false,
    latency: 150,
    downloadThroughput: 200 * 1024,
    uploadThroughput: 200 * 1024,
  });

  // Throttled: tap Menu the moment it paints, before React has attached.
  await page.goto("/", { waitUntil: "commit" });
  const summary = page.locator("details[data-menu] summary");
  await summary.waitFor({ state: "visible", timeout: 60000 });
  const hydratedAtTap = await hydrated(page);
  await summary.tap();
  ok(!hydratedAtTap, "the tap happened BEFORE hydration (throttled CPU 4x + slow network)");
  ok(await isOpen(page), "first tap opened the menu before hydration");
  ok(
    await page.getByRole("link", { name: "Services", exact: true }).last().isVisible(),
    "menu links are visible after the first tap",
  );
  // After hydration React takes over without closing it, and keyboard behaviour works.
  await page.waitForFunction(
    () => {
      const el = document.querySelector("details[data-menu] summary");
      return !!el && Object.keys(el).some((k) => k.startsWith("__reactProps"));
    },
    null,
    { timeout: 90000 },
  );
  ok(await isOpen(page), "menu stays open when React takes over");
  await page.keyboard.press("Escape");
  ok(!(await isOpen(page)), "Escape closes the menu after hydration");
  ok(
    await page.evaluate(
      () => document.activeElement === document.querySelector("details[data-menu] summary"),
    ),
    "focus returns to the Menu button after Escape",
  );
  await page.keyboard.press("Enter");
  ok(await isOpen(page), "Enter on the focused Menu button reopens it (keyboard)");
  await ctx.close();

  // No JavaScript at all: the menu still opens and links navigate.
  const ctx2 = await browser.newContext({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
    javaScriptEnabled: false,
    baseURL: base,
  });
  const p2 = await ctx2.newPage();
  await p2.goto("/");
  await p2.locator("details[data-menu] summary").tap();
  ok(await isOpen(p2), "menu opens with JavaScript disabled");
  await p2.getByRole("link", { name: "Services", exact: true }).last().click();
  ok(p2.url().includes("/services"), "a menu link navigates without JavaScript");
  await ctx2.close();

  await browser.close();
  console.log(failures ? `${failures} FAILED` : "ALL PASSED");
  process.exit(failures ? 1 : 0);
})();
