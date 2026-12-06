# Premium design, motion and UX refinement: delivery report

Branch: `design-refinement` (local until the single push; nothing deployed). Includes all functional work (customer history, outbound leads, Growth Toolkit, Worker hardening, CMS fixes). Staging D1 is at schema version 5 (0001 to 0005 recorded), so the push order is satisfied.

## What changed
Design system (ivory / charcoal / stone / deep teal / bright teal / restrained magenta; Barlow Condensed + Inter; CSS-only motion, reduced-motion respected, no new dependencies) applied to: Home (sections A to K), Services, Our Work, About & Areas, Partnerships, Quote form, Business Manager (shell, Home, lists, detail, Website, Growth Toolkit, More) and the staging sign-in. Tokens, components and the full **motion inventory** are in `docs/DESIGN-SYSTEM.md` (section 9 and the motion table).

Authenticity rules kept: the before/after slider renders only for pairs flagged `verified`; every `/demo-assets` photo carries a small "Sample / Illustrative photo" label (now enforced in code for all placements); prices show only when confirmed; no invented claims, awards or testimonials; new Partnerships and About wording is for Bob to read before use.

## Screenshots
Before/after JPEGs (390 and 1440) in `docs/design-refinement/{home,services,our-work,about,partnerships,quote,manager}/`; Quote and Manager also at 320, 768, 1024, 1920. Full 8-width sweep (320, 375, 390, 430, 768, 1024, 1440, 1920) x 11 pages was run: **no horizontal overflow, no page errors**. Reduced-motion captures were generated at 390 and 1440 but have not been visually inspected.

## Performance (Lighthouse 12.8.2, mobile, simulated 4G, brotli, 3 runs, median)
| Page | Score | LCP | Transfer | Original baseline LCP |
|---|---|---|---|---|
| Home | 81 | 4.3 s | 589 KB | 5.8 s (73 score, 1014 KB) |
| Services | 86 | 3.5 s | 428 KB | 3.4 s |
| Our Work | 82 | 4.0 s | 789 KB | 3.8 s |
| Partnerships | 83 | 3.7 s | 433 KB | 3.8 s |
| Quote | 87 | 3.3 s | 349 KB | 3.3 s |

CLS 0.000 everywhere; TBT under 90 ms. **The LCP target of 2.5 s is NOT met** (Home 4.3 s). On Home the hero image arrives in about 0.6 s but is painted about 2.7 s later: render delay under simulated slow 4G with 4x CPU throttling (render-blocking CSS, JS hydration), not bytes. Likely next steps (not done, would need design-neutral experiments): inline critical CSS, a smaller mobile hero crop, deferring non-critical JS. Real-device LTE would likely measure better than this simulation, but that is unmeasured.

## Verification
- `tsc` clean; eslint 0 errors (21 existing warnings); Vitest 628 passed, 1 skipped (gated icons).
- Content-resilience tests (`src/test/design-resilience.test.tsx`, 27): long/short/added/hidden/zero/one services, changed prices, missing images, slider keyboard and verified/illustrative/broken-image cases, About/Partnerships variants.
- `e2e/mobile-flow.cjs` (demo build): ALL PASSED. `e2e/live-flow.cjs` (production build, real Worker code, mocked Turnstile, in-memory D1): ALL PASSED. The old `filter=finished` failure was a test race and is fixed.
- axe (WCAG 2.2 AA + best practice): quote, Manager and Toolkit clean. Remaining best-practice notes: the sticky mobile quote link is outside a landmark ("region"); a "label-content-name-mismatch" on a gallery "View larger" button on Home. Services at 1024 had one contrast flag on the final CTA body text (`text-white/90` on deep teal) that was not confirmed (may be a mid-fade capture). Manager brand label mismatch was fixed.

## Not verified / known gaps
- Slider drag by touch/pointer not exercised in a real browser (keyboard and logic tested).
- No real before/after pair exists, so no slider appears in production until Bob marks a genuine pair `verified`.
- Real work photos are 225 to 372 px wide: too small to replace the hero, which remains a labelled sample. Bob's originals are needed.
- Manager icons, `favicon.svg` and the static fallback page still use the older `#0B0F14` (logo approval gate); inquiry-detail Call/Text/Email buttons remain charcoal.
- Hosted Pages CMS, push notifications, VAPID and key-rotation acceptance still need Cowork.

## Cowork acceptance checklist (after the push deploys to staging)
1. `/api/owner/health` reports schema version 5, required 5, ok; `/api/owner/inquiries` returns 200 (was 500 before 0003).
2. POST `/api/inquiries` still returns 503 `disabled`; `SUBMISSIONS_ENABLED` unchanged.
3. Staging sign-in page renders and signs in (new styling); Manager installs as PWA; offline page shows.
4. Walk every public page at phone and desktop; confirm sample labels, no invented prices, no overflow.
5. Quote form (staging test mode): errors, review step, "not a confirmed appointment" wording.
6. Manager: Home tiles, search, customer history, outbound lead and partner creation, Completed vs Closed filters, Growth Toolkit.
7. Read the new Partnerships/About wording with Bob; confirm service-area names and availability statements.
8. Run the `docs/FINAL-ACCEPTANCE.md` items A to N and the hosted-CMS checks.
