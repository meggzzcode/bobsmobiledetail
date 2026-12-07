// node navcheck.cjs <base>   sticky bottom nav / sheet / keyboard checks with iPhone emulation (viewport scrolling)
const { chromium, devices } = require("playwright");
const base = process.argv[2];
let fails = 0;
const ok = (c, m) => {
  console.log(`${c ? "PASS" : "FAIL"}  ${m}`);
  if (!c) fails++;
};
(async () => {
  const browser = await chromium.launch({ args: ["--no-sandbox"] });
  for (const [name, dev] of [
    ["iPhone 14", "iPhone 14"],
    ["iPhone SE", "iPhone SE"],
  ]) {
    const ctx = await browser.newContext({
      ...devices[dev],
      baseURL: base,
      reducedMotion: "reduce",
    });
    const page = await ctx.newPage();
    for (const path of [
      "/manager/",
      "/manager/schedule/",
      "/manager/inquiries/",
      "/manager/inquiries/q-1042/",
      "/manager/more/",
    ]) {
      await page.goto(path);
      await page.waitForTimeout(900);
      await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
      await page.waitForTimeout(200);
      const r = await page.evaluate(() => {
        const nav = document
          .querySelector('nav[aria-label="Business Manager"]')
          .getBoundingClientRect();
        const kids = [...document.querySelectorAll("main *")].filter((e) => {
          const b = e.getBoundingClientRect();
          const d = e.closest("details:not([open])");
          return b.height > 0 && b.width > 0 && (!d || e.closest("summary") || e === d);
        });
        const lastBottom = Math.max(...kids.map((e) => e.getBoundingClientRect().bottom));
        return { navTop: nav.top, lastBottom, vh: innerHeight };
      });
      ok(
        r.lastBottom <= r.navTop + 0.5,
        `${name} ${path}: last content (${Math.round(r.lastBottom)}) ends above the bottom bar (${Math.round(r.navTop)})`,
      );
    }
    // sheet: every button reachable, nothing under the bottom edge; keyboard (visual viewport) shrinks the sheet
    await page.goto("/manager/inquiries/q-1042/");
    await page.getByTestId("prepare-quote-open").click();
    await page.waitForSelector('[data-testid="prepare-quote"]');
    const save = page.getByTestId("save-quote");
    await save.scrollIntoViewIfNeeded();
    const sb = await save.boundingBox();
    const vh = page.viewportSize().height;
    ok(sb.y + sb.height <= vh, `${name}: Save price button reachable inside the sheet`);
    await page.getByLabel(/Your total price/).focus();
    const kb = await page.evaluate(() => {
      const vv = window.visualViewport;
      const sheet = document.querySelector('[data-testid="sheet"]');
      const before = sheet.getBoundingClientRect().bottom;
      Object.defineProperty(vv, "height", { configurable: true, value: 420 });
      vv.dispatchEvent(new Event("resize"));
      return new Promise((res) =>
        setTimeout(() => {
          const r = sheet.getBoundingClientRect();
          res({ before, bottom: r.bottom, top: r.top, innerH: innerHeight });
        }, 150),
      );
    });
    ok(
      kb.bottom <= 420 + 1 && kb.top >= 0,
      `${name}: with a 420px visual viewport (keyboard) the sheet moves above it (bottom ${Math.round(kb.bottom)}, top ${Math.round(kb.top)})`,
    );
    await ctx.close();
  }
  await browser.close();
  console.log(fails ? `${fails} FAILED` : "all passed");
  process.exit(fails ? 1 : 0);
})();
