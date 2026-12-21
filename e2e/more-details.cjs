/**
 * On quote step 2 the optional notes for Bob (what needs attention, condition, other vehicle, regular visits) fold
 * away once a service is chosen. Most scripts tick chips inside that section, and many use `force: true`, which
 * skips Playwright's locator handlers, so the section is opened inside the page itself the moment it appears.
 * The collapsed default is asserted in src/test/quote-journey.test.tsx.
 */
async function autoOpenMore(page) {
  await page.addInitScript(() => {
    const open = () => {
      for (const b of document.querySelectorAll(
        '[data-testid="more-details"] button[aria-expanded="false"]',
      )) {
        b.click();
      }
    };
    new MutationObserver(open).observe(document, {
      childList: true,
      subtree: true,
      attributes: true,
    });
  });
}
module.exports = { autoOpenMore };
