/* Checks that a gallery video file is not requested until the visitor taps Play.
 * Run: node e2e/video-no-preload.cjs <baseUrl> [clip-file-name]   (needs `playwright`; not part of the unit-test run)
 * Needs a built site whose Our Work gallery has an item with a usable video (an mp4 plus its entry in
 * src/lib/video-manifest.json). Not committed with a fixture: make a throwaway clip with ffmpeg outside the repo. */
const { chromium } = require("playwright");
const base = (process.argv[2] || "http://localhost:4173").replace(/\/$/, "");
const clip = process.argv[3] || "clip.mp4";
(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  const reqs = [];
  page.on("request", (r) => reqs.push(r.url()));
  await page.goto(`${base}/our-work/`, { waitUntil: "networkidle" });
  const n = () => reqs.filter((u) => u.endsWith(clip)).length;
  let ok = n() === 0 && (await page.locator("video").count()) === 0;
  await page.locator("button[aria-label$='(video)']").first().click();
  await page.waitForTimeout(500);
  ok = ok && n() === 0;
  await page.getByRole("button", { name: /^Play video:/ }).click();
  await page.waitForTimeout(1500);
  const v = page.locator("video");
  ok =
    ok &&
    n() >= 1 &&
    (await v.evaluate((e) => e.controls && e.playsInline && !e.hasAttribute("autoplay")));
  console.log(
    ok ? "PASS: no video request before the tap; controls, playsInline, no autoplay" : "FAIL",
  );
  await browser.close();
  process.exit(ok ? 0 : 1);
})();
