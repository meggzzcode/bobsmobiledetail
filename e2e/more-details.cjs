/**
 * On quote step 2 the optional notes for Bob (what needs attention, condition, other vehicle, regular visits) fold
 * away once a service is chosen. Most scripts tick chips inside that section, so open it whenever it appears.
 * The collapsed default itself is asserted in src/test/quote-journey.test.tsx.
 */
function autoOpenMore(page) {
  return page.addLocatorHandler(
    page.getByRole("button", { name: /Add details for Bob/, expanded: false }),
    async (btn) => {
      await btn.click();
    },
  );
}
module.exports = { autoOpenMore };
