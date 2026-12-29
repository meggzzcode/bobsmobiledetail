/* Unknown vs configured travel on the public quote form (fictional data), in a real browser.
 *
 * The committed travel.json says "confirm" (Bob confirms travel), which the other scripts cover. This script needs a
 * build whose travel policy is configured, so it can prove each state reads correctly:
 *   included  : travel is part of the price: a complete "Estimated total", Travel "Included", never "to be confirmed".
 *   flat      : a fixed fee ($25 here) is in the total.
 *   zip       : zone A included, zone B $20, a ZIP outside every zone stays unknown (a subtotal, never a total).
 *
 *   node e2e/quote-travel.cjs <baseUrl> --policy=included|flat|zip [--vp=390x844] [--shots=<dir>]
 *
 * Build recipe (evidence only; the travel.json edit is NOT committed):
 *   write src/content/travel.json with the policy below, `npm run build:static`, then `git checkout src/content/travel.json`.
 *     included: {"policy":"included"}
 *     flat:     {"policy":"flat","flatAmount":"25"}
 *     zip:      {"policy":"zip","zones":[{"name":"Sample zone A","zips":["30101","30102"],"included":true},
 *                                        {"name":"Sample zone B","zips":["30103","30104"],"amount":"20"}]}
 * Serve with e2e/pages-server.mjs (demo build). Exit code 1 on any FAIL. */
const { chromium } = require("playwright");
const fs = require("node:fs");

const argv = process.argv.slice(2);
const base = argv.find((a) => !a.startsWith("--")) ?? "http://localhost:5500";
const opt = (n) =>
  argv
    .find((a) => a.startsWith(`--${n}=`))
    ?.split("=")
    .slice(1)
    .join("=");
const POLICY = opt("policy") ?? "zip";
const [VW, VH] = (opt("vp") ?? "390x844").split("x").map(Number);
const SHOTS = opt("shots");
let failures = 0;
const ok = (c, m) => {
  console.log(`${c ? "PASS" : "FAIL"}  ${m}`);
  if (!c) failures++;
};

/** Step 1 of the booking form: where the car is. */
async function address(page, zip = "30141") {
  await page.getByLabel(/^Street address/).fill("12 Sample St");
  await page.getByLabel(/^City/).fill("Hiram");
  await page.getByLabel(/^ZIP code/).fill(zip);
  await page.getByRole("button", { name: /Continue/ }).click();
}

async function summaryFor(browser, zip, label) {
  const ctx = await browser.newContext({ viewport: { width: VW, height: VH }, baseURL: base });
  const page = await ctx.newPage();
  await page.goto("/request-quote/");
  await page.getByTestId("quote-flow").waitFor();
  await address(page, zip);
  await page.getByRole("radio", { name: "SUV / Crossover" }).check({ force: true });
  await page.getByRole("button", { name: /Continue/ }).click();
  await page.getByRole("radio", { name: /Interior Refresh/ }).check({ force: true });
  await page.getByRole("button", { name: /Continue/ }).click();
  await page.getByRole("button", { name: /Continue/ }).click(); // day and time are optional
  await page.getByLabel(/^First name/).fill("Sam");
  await page.getByLabel(/^Last name/).fill("Lee");
  await page.getByLabel(/^Phone number/).fill("(770) 555-0100");
  await page.getByRole("radio", { name: "Text" }).check({ force: true });
  const text = await page.getByTestId("summary-estimate").innerText();
  if (SHOTS) {
    fs.mkdirSync(SHOTS, { recursive: true });
    await page.getByTestId("summary-estimate").screenshot({
      path: `${SHOTS}/travel-${POLICY}-${label}-${VW}.png`,
    });
  }
  await ctx.close();
  return text.replace(/\s+/g, " ");
}

(async () => {
  const browser = await chromium.launch();
  if (POLICY === "included") {
    const t = await summaryFor(browser, "30141", "any-zip");
    ok(/Travel Included/.test(t), "included: travel reads Included");
    ok(/Estimated total \$145/.test(t), "included: a complete total");
    ok(!/to be confirmed/i.test(t), "included: nothing is 'to be confirmed'");
    ok(
      /This is an estimate\. Travel and your final price come from Bob/.test(t),
      "included: the disclaimer",
    );
  } else if (POLICY === "flat") {
    const t = await summaryFor(browser, "30141", "any-zip");
    ok(
      /Travel \$25/.test(t) && /Estimated total \$170/.test(t),
      "flat: the fee is in the total ($145 + $25)",
    );
    ok(!/to be confirmed/i.test(t), "flat: nothing is 'to be confirmed'");
  } else {
    const a = await summaryFor(browser, "30101", "zone-a");
    ok(
      /Travel Included/.test(a) && /Estimated total \$145/.test(a),
      "zip zone A: included, complete total",
    );
    const b = await summaryFor(browser, "30103", "zone-b");
    ok(/Travel \$20/.test(b) && /Estimated total \$165/.test(b), "zip zone B: $20 in the total");
    const out = await summaryFor(browser, "99501", "outside");
    ok(
      /Estimated subtotal \$145/.test(out) && /Travel To be confirmed/.test(out),
      "outside every zone: a subtotal and travel to be confirmed",
    );
    ok(!/Estimated total/.test(out), "outside every zone: never called a total, never $0");
    ok(
      /Travel and your final price come from Bob/.test(out),
      "outside every zone: Bob confirms travel and the final price",
    );
  }
  await browser.close();
  console.log(failures ? `\n${failures} FAILED` : "\nAll travel checks passed");
  process.exit(failures ? 1 : 0);
})();
