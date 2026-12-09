# Browser tests (Playwright)

`npm run test:e2e` builds the site four ways, serves them locally and runs every script. Nothing touches
Cloudflare, a real database, notifications or real submissions. Needs `playwright` + Chromium (a global install is
fine; the runner adds `npm root -g` to `NODE_PATH`). Ports 4890-4894 (`E2E_PORT_BASE` moves them).

| Script                                                    | Target                                                                                                                     | Covers                                                                                                                                     |
| --------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| `e2e/mobile-flow.cjs <url>`                               | demo build (`e2e/pages-server.mjs`)                                                                                        | phone layout, forms, owner demo, Growth (three sections)                                                                                   |
| `e2e/live-flow.cjs <url>`                                 | live build + `e2e/local-server.ts` (real Worker code, in-memory D1, mocked Turnstile)                                      | submissions, owner inbox, PWA/offline, Growth                                                                                              |
| `e2e/community-owner-flow.cjs <url> [videoDir]`           | live build + `e2e/local-server.ts`                                                                                         | owner community-visit workflow, two residents racing for one time, confirm and complete                                                    |
| `e2e/manager-detail-pages.cjs <url> demo\|live`           | either                                                                                                                     | direct open + refresh of `/manager/partner/`, `/visit/`, `/visit-new/`                                                                     |
| `e2e/community-links.cjs <url> pages\|staging`            | demo build via Pages emulation; staging build via the staging Worker entry                                                 | resident links, see COMMUNITY-LINKS.md                                                                                                     |
| `e2e/quote-scenarios.cjs <url> [--live]`                  | demo build, or the staging-like live build                                                                                 | the five customer scenarios: taps, typed fields, step heights                                                                              |
| `e2e/quote-behaviour.cjs <url> [--closed=<url>]`          | staging-like live build (+ a second server with `SUBMISSIONS_ENABLED=false`)                                               | step scroll/focus, keyboard viewport, slow network, retry, Turnstile                                                                       |
| `e2e/opportunities.cjs <url>`                             | fresh staging Worker on the staging-like live build (own port, empty DB), `E2E_OWNER_KEY`, optional `E2E_AXE=<axe.min.js>` | Customer opportunities: empty state, repeat customer, quote snooze/clock, consolidated card, partner, restriction, mobile widths, keyboard |
| `e2e/quote-server-errors.cjs <url>`                       | staging Worker entry + a live (non-demo) build, needs `E2E_OWNER_KEY` (below)                                              | public quote form vs REAL server rejections (below)                                                                                        |
| `e2e/quote-travel.cjs <url> --policy=included\|flat\|zip` | demo build made with a temporary `travel.json` (recipe in the script header; not run by `npm run test:e2e`)                | unknown vs included/flat/ZIP travel wording and totals                                                                                     |

Build recipes (what the runner does): demo = `npm run build:static`; live-like =
`VITE_DEMO_MODE=false VITE_SITE_URL=https://example.test VITE_TURNSTILE_SITE_KEY=1x00000000000000000000AA npm run build:static`
(the script asserts `https://example.test`; the dummy key lets the page ask for the mocked Turnstile);
staging = `VITE_APP_ENV=staging npm run build:static`; quote-errors = staging plus the live-like variables (`VITE_DEMO_MODE=false VITE_SITE_URL=https://example.test VITE_TURNSTILE_SITE_KEY=1x00000000000000000000AA`). `e2e/local-server.ts` takes `PORT`, `E2E_ROOT` (build directory),
`E2E_STAGING=1` (real staging Worker entry; prints the fixed e2e keys). Run it with `node_modules/.bin/jiti`.

`e2e/toolkit-pack.fixture.json` is the sample Growth pack the live flow serves in place of the owner endpoint; it must
equal `SAMPLE_PACK` (checked by `src/test/e2e-fixtures.test.ts`; regenerate it when the pack changes).

**Quote server errors** (`e2e/quote-server-errors.cjs`): the browser's own `/api/inquiries` request is intercepted and ONE
field from each step is made invalid (a unique client address per request avoids the Worker's rate limit), so the real
Worker code answers `invalid_input` (400) or `pricing_changed` (409). Per field it asserts: right step, input rendered and
visible, error text visible and linked by `aria-describedby`, error summary (role=alert) links the field, focus on the
input, every other answer kept, correction then retry succeeds, exactly one inquiry stored (owner API `total`),
same submission id, estimate and pricing version unchanged; axe (WCAG 2.2 AA) on each error state at 390, 320 and 1440 px
when `--axe=<axe.min.js>` or `E2E_AXE` is given (skipped otherwise). Also covers several refusals across steps, the two
`pricing_changed` causes (stale version, estimate mismatch), and a lost answer: an unchanged retry is a duplicate (one
inquiry); a retry with changed details gets `conflict` and the customer is asked: keep the earlier request (the original answers are
replayed: still one inquiry, the original reference) or send the changes as a new request (a fresh id: two inquiries, by
choice). See `docs/FINAL-QUOTE.md`. Run by hand: build as above, then
`E2E_STAGING=1 E2E_ROOT=<build>/.output/public PORT=5200 node_modules/.bin/jiti e2e/local-server.ts` and
`E2E_OWNER_KEY=<printed owner key> node e2e/quote-server-errors.cjs http://localhost:5200 [--only=<case>]`.
The Worker/jsdom side lives in `worker/test/quote-server-errors.test.ts` (every field name the Worker can return) and
`src/test/quote-flow.test.tsx` ("server invalid_input").

**TODO(quote-3-step)**: the quote form is being rebuilt as three steps. The old single-page form steps in
`mobile-flow.cjs` and `live-flow.cjs` run only while that form is present (`E2E_SKIP_QUOTE_UI=1` forces the skip;
the live flow then stores the inquiry through the public API so the rest still runs). Rewrite them for the new form
and delete the guards.

The Vitest suite is separate (`npm test`). Two historical "worktree-only" failures were environmental, not product
defects: `worker/test/staging-setup.test.ts` assumed the checkout was exactly three directories deep (fixed to use the
filesystem root), and `src/test/app-routing.test.tsx` fails with Vite "Denied ID" when `node_modules` is a symlink to
another directory (use a real `node_modules` in the checkout).
