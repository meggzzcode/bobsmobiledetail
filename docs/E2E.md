# Browser tests (Playwright)

`npm run test:e2e` builds the site three ways, serves them locally and runs every script. Nothing touches
Cloudflare, a real database, notifications or real submissions. Needs `playwright` + Chromium (a global install is
fine; the runner adds `npm root -g` to `NODE_PATH`). Ports 4890-4892 (`E2E_PORT_BASE` moves them).

| Script                                          | Target                                                                                | Covers                                                                 |
| ----------------------------------------------- | ------------------------------------------------------------------------------------- | ---------------------------------------------------------------------- |
| `e2e/mobile-flow.cjs <url>`                     | demo build (`e2e/pages-server.mjs`)                                                   | phone layout, forms, owner demo, Growth (three sections)               |
| `e2e/live-flow.cjs <url>`                       | live build + `e2e/local-server.ts` (real Worker code, in-memory D1, mocked Turnstile) | submissions, owner inbox, PWA/offline, Growth                          |
| `e2e/manager-detail-pages.cjs <url> demo\|live` | either                                                                                | direct open + refresh of `/manager/partner/`, `/visit/`, `/visit-new/` |
| `e2e/community-links.cjs <url> pages\|staging`  | demo build via Pages emulation; staging build via the staging Worker entry            | resident links, see COMMUNITY-LINKS.md                                 |

Build recipes (what the runner does): demo = `npm run build:static`; live-like =
`VITE_DEMO_MODE=false VITE_SITE_URL=https://example.test VITE_TURNSTILE_SITE_KEY=1x00000000000000000000AA npm run build:static`
(the script asserts `https://example.test`; the dummy key lets the page ask for the mocked Turnstile);
staging = `VITE_APP_ENV=staging npm run build:static`. `e2e/local-server.ts` takes `PORT`, `E2E_ROOT` (build directory),
`E2E_STAGING=1` (real staging Worker entry; prints the fixed e2e keys). Run it with `node_modules/.bin/jiti`.

`e2e/toolkit-pack.fixture.json` is the sample Growth pack the live flow serves in place of the owner endpoint; it must
equal `SAMPLE_PACK` (checked by `src/test/e2e-fixtures.test.ts`; regenerate it when the pack changes).

**TODO(quote-3-step)**: the quote form is being rebuilt as three steps. The old single-page form steps in
`mobile-flow.cjs` and `live-flow.cjs` run only while that form is present (`E2E_SKIP_QUOTE_UI=1` forces the skip;
the live flow then stores the inquiry through the public API so the rest still runs). Rewrite them for the new form
and delete the guards.

The Vitest suite is separate (`npm test`). Two historical "worktree-only" failures were environmental, not product
defects: `worker/test/staging-setup.test.ts` assumed the checkout was exactly three directories deep (fixed to use the
filesystem root), and `src/test/app-routing.test.tsx` fails with Vite "Denied ID" when `node_modules` is a symlink to
another directory (use a real `node_modules` in the checkout).
