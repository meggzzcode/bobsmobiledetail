# UX correction report

Candidate: branch `ux-correction`, built on release candidate 4a38028 plus Customer Opportunities (schema 8). Not pushed, not deployed, not hosted-accepted. Every result below is **local**: demo builds, local Worker-backed staging code, Chromium emulation, independent agent walkthroughs (not a human study, not a real iPhone, no screen reader).

## A. Release identity

- Final commit: see `git log -1 ux-correction`. Verified from a fresh clone with a fresh install: tsc, eslint (0 errors, 37 warnings), build, public-output check, vitest (91 files, 1712 passed, 1 skipped) and the full e2e suite (all scripts passed).
- Includes migration 0008 (Customer Opportunities, REQUIRED_SCHEMA 8). The staging D1 is at schema 7: do not deploy this Worker until the owner authorizes applying 0008 (see MIGRATION-HANDOFF.md). Rollback: `worker/migrations/rollback/0008_down.sql`.
- No Worker deploy, no remote migration, no push, no change to submissions or notifications.

## B. Initial findings (baseline, independent testers, three registers)

Public site: menu needed hydration, long partnerships page, service cards crowded, quote journey 8 taps. Owner: Home heavy, appointment cards without dates, quote-provided status contradicting "no quote", Promote defaulted to the wrong partner, More page 4783 px. Community: status link failed from a bookmark, no clear provisional state, flyer QR small.

## C. Corrections (problem → change → verification)

- Menu first tap: native `<details>` opens before JavaScript; closes only on a real route change (second pass found it self-closing at hydration; fixed, tested).
- Quote journey: service-first order, early estimate, history entry per step, four taps for a known service; Back and error scrolling fixed after integration e2e regressions.
- Public pages: compact Services, focused About, shorter Partnerships, captions that name the service, footer and menu targets 44 px.
- Manager Home: actionable "Needs your attention", jobs awaiting Complete first, "Tomorrow" separate, quick actions directly under the attention list, truncation removed.
- Inquiries: one status vocabulary ("Appointment agreed"), derived primary action ("Open appointment"), appointment cards with weekday/date/time, "Record the price you gave" workflow, list puts New and follow-up-due first.
- Schedule and appointment form: week starts at today, order Customer/Vehicle & service/Date & time, conflict named beside the times with "Use H:MM instead", default start next free half hour.
- Growth, Promote, More, Website, Help: reduced repetition, purpose grouping, honest website wording, Help steps checked against real labels by a test.
- Community: private token stays in the address bar only (not storage, not sent except in a POST body), "Copy private link", refresh on return, truthful 429 wording ("about ten minutes", matches Retry-After 600), 429 alert scrolls into view.
- Accessibility: logo link and appointment buttons have accessible names that start with their visible text; focus returns to the opener on sheets and dialogs.
  Each has a regression test (`quote-journey`, `shell-fixes`, `manager-fixes2`, `manager-home`, `manager-m1`, `community-public`, `help-labels`, e2e `menu-first-tap`, `header-fixes`, `community-resident`, `opportunities`, `mobile-flow`).

## D. Before/after

Second-pass independent testers reported: no regression and no Blocking issue in any of the three areas, with improvements per task (public: hero call/text in first viewport at all five phone sizes, 4-tap quote, axe 0 violations; owner: 11 of 12 tasks improved, Home and More shorter; community: no regressions). Screenshots and recordings: scratchpad `evidence-final/INDEX.md` (outside the repo).

## E. Product review against the eight gates (evidence-based, local only)

Visual, customer, owner, business value, accessibility (axe clean on tested states), engineering (clean checkout green), independent ownership (docs and tests), performance (not re-measured on hosted; PERFORMANCE.md unchanged): each met locally. None is claimed met on hosted infrastructure or a real device.

## F. Engineering verification

See A. First failures were kept as evidence: integrated e2e (5 scripts, root-caused to 3 product regressions and obsolete tests), e2e after the second fix batch (opportunities menu closed on list refresh; heading focus fallback overrode a page's own focus return). Both fixed and rerun green. Known environmental artifact: 5 vitest suites fail inside agent worktrees with symlinked node_modules ("Denied ID … woff2?url"); they pass in the main and clean checkouts.

## G. Remaining limitations

- **Hosted acceptance:** everything in HOSTED-ACCEPTANCE.md §19.
- **Real device:** iPhone first tap, keyboard, Dynamic Type; the home page body overflows at 200% root text (header fixed).
- **Local, nonblocking:** home page long at 390 px (~6,600 px); at 320×640 the first job card is below the nav; Opportunities "…" menu aria-hidden-focus while open; two empty-text 25×48 links reported by a reviewer were not reproduced; canceled-appointment note exists only for the current visit.
- **Not exercised:** real website editor, photo replacement, publication, Worker-backed Home/More beyond e2e, screen readers.
- Older docs (FINAL-GROWTH, FINAL-BACKEND, RELEASE-CANDIDATE) still describe the old sessionStorage status-token behavior.

## H. Autonomous decisions

Kept price prefill labelled "a suggestion"; "held provisionally" does not change slot counts; status derived in the store seed rather than the client; Worker list ordering changed (New/follow-up-due first, no schema change); modal menu restored over non-modal.

## I. Decisions for the owner

Token staying in the address bar; whether provisional holds should hold the slot; whether ~19 status reads per address is acceptable on shared Wi-Fi; out-of-area policy; empty vs prefilled price field; home page length; applying migration 0008; publication of any new hash (fast-forward only, fresh written authorization).

## J. Business inputs needed from Bob

1. Out-of-area ZIP policy and travel rule. 2. Payment methods and timing. 3. Weather policy. 4. Service durations and what Thorough Clean includes. 5. Water and power needs. 6. Apartment/workplace permission steps. 7. Insurance, permits, wastewater answers for property managers. 8. Confirmed prices (pricesConfirmed is false) and how prices vary by vehicle. 9. "Meet Bob" bio and photo. 10. Larger original photos and one-line service captions. 11. Dated, attributable reviews and a review destination link. 12. Logo approval. 13. Whether partnership forms must require both phone and email.
