# Release-candidate report (final quality, design, usability and engineering audit)

Status: **local release candidate, not deployed, not pushed.** Submissions (`SUBMISSIONS_ENABLED`) and
notifications (`PUSH_ENABLED`) stay disabled. Nothing here claims hosted CMS behaviour, a real iPhone, live role
isolation, production readiness or a successful deployment: none of those has been observed.

## 1. Branch and commit

- Local branch `community-scheduling` (integrated line). Engineering branch `claude/bobs-detail-website-engineering-ag2ue4`
  remote head is still `a8a4590`; **nothing has been pushed to it**. The hand-off to Cowork needs the owner to
  authorize the push (or a branch Cowork can fetch).
- Integrated: scheduling, Manager core, Growth, community pages, media pipeline, quote pricing (phase 1), the
  three-step public quote form, owner quote UI, direct-link routing, creative pass, and this audit
  (public site, quote form, Manager, Growth and community, backend and security, performance).

## 2. What changed in this audit (classified; only defects and usability weaknesses were fixed)

Full findings tables: `AUDIT-PUBLIC.md`, `AUDIT-QUOTE.md`, `AUDIT-MANAGER.md`, `AUDIT-GROWTH.md`, `AUDIT-BACKEND.md`.

| Area         | Fixed                                                                                                                                                                                                                                                                                                                                                                  | Left alone (reason)                                                                    |
| ------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------- |
| Public       | workmanship photo frames, logo size, service tile quote links, reviews heading, Meet Bob card, phone footer density, always-visible service descriptions, compact comparison, compact quote-route footer, branded 404 with real 404 status                                                                                                                             | Thorough Clean photo, Meet Bob portrait/bio, inclusions (missing business information) |
| Quote form   | step heights down about 1 to 1.5 screens, estimate placed under the choices, collapsed appointment preference, email only when chosen, summary and success hierarchy, step-scroll/focus defects                                                                                                                                                                        | step 2 still long at 320 px (content), duplicate-inquiry edge case (see 8)             |
| Manager      | Home counts and priority, one shared appointment card, Complete job only once started (early completion needs confirmation), schedule dot legend, keyboard/sticky-nav fixes, status-dependent inquiry detail, one "Change status" sheet, progressive disclosure, delete confirmation, plain Prepare-quote wording                                                      | none outstanding beyond hosted checks                                                  |
| Growth       | one page with three views (My partnerships, Find new partners, Promote your business), concise prospect cards, QR codes verified by decoding, add-partner confirmation, resident private-quote links now carry the partner `ref` (`quoteRef`, additive, no schema change)                                                                                              | flyer logo (logo not approved)                                                         |
| Backend      | unknown filter now 400 everywhere (was "everything"), atomic inquiry delete, idempotency-key reuse with different content is a 409, rate limiting cannot silently turn off on a hosted Worker, invalid pricing configuration reported (still fails closed), Manager server rules (a customer with an upcoming appointment cannot be hand-completed, closed or deleted) | unused shadcn files (install weight only)                                              |
| Performance  | home LCP 4.50 s to 2.85 s; /our-work/ 3.90 s to 2.41 s; /request-quote/ 3.45 s to 1.65 s (before the change below)                                                                                                                                                                                                                                                     | see 7                                                                                  |
| Test harness | stale e2e steps updated for the new UI; e2e scripts no longer collide on partner name or type into an unhydrated form                                                                                                                                                                                                                                                  |                                                                                        |

Integration fix found only by running the merged tree: the deferred script start-up (performance change)
lost taps on the quote form, so **`/request-quote` and `/community/*` keep immediate hydration**
(`scripts/finalize-static.mjs`).

## 3. Migration sequence and deployment safeguard

- Order: **0003, 0004, 0005, 0006, 0007, then the Worker** (database first, Worker second). `REQUIRED_SCHEMA = 7`.
  Each migration has a rollback file in `worker/migrations/rollback/`; data seeded at every earlier schema survives
  the later migrations (tested). Exact procedure, verification SQL and the Time Travel recovery point:
  `MIGRATION-HANDOFF.md`.
- Safeguard: the Worker answers 503 `schema_outdated` and writes nothing if the database is behind;
  `scripts/check-schema-gate.mjs` is the first step of `build:staging` and fails a build against an old database.
  Which deployment paths run the gate: `MIGRATION-HANDOFF.md` ("Which deployment paths run the gate").
  A hand-typed `wrangler deploy` or the dashboard Deploy button bypasses the gate; the 503 guard is the backstop.
- Do not apply migrations on the owner's behalf from here: AGENTS.md reserves Lovable's database; the Worker's D1
  schema is applied by Cowork with the owner's written authorization.

## 4. Pricing and media architecture

- Pricing: `src/shared/pricing.ts` (integer cents, vehicle categories, unknown is never 0, five travel policies,
  default "confirm"); the Worker recomputes and refuses a changed price (409 `pricing_changed`, nothing stored);
  the snapshot is immutable. Prices show only when `pricesConfirmed`. Contract: `QUOTE-PRICING.md`.
- Media: GitHub Action processing plus a build-time publish gate; limits 12 photos, 2 videos, 3 homepage previews;
  `/uploads/*` renders only when listed in `media.json` `approvedUploads` (empty today). `MEDIA-PIPELINE.md`, `MEDIA-LIMITS.md`.

## 5. Tests (clean clone of the merged tree, then this tree)

| Check                                  | Result                                                                                                                                                                                                                                   |
| -------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| tsc                                    | pass                                                                                                                                                                                                                                     |
| eslint                                 | 0 errors (existing react-refresh warnings only)                                                                                                                                                                                          |
| vitest                                 | 70 files, 1332 passed, 1 skipped on the merged tree (skipped: manager-branding icon test, logo not approved). A clean clone run before `build:static` shows 5 skipped because build-dependent checks skip without build output           |
| `build:static` / `check:public-output` | pass                                                                                                                                                                                                                                     |
| `npm run test:e2e`                     | all 7 scripts pass on the final run (mobile-flow, manager-detail-pages demo and live, community-links Pages and staging, live-flow, quote-server-errors); the quote scenarios A to E and the behaviour script pass when run on their own |
| axe                                    | no violations at 390, 320 and 1440 on the audited public pages, quote, Manager, Growth and resident states (agents' runs)                                                                                                                |
| prettier                               | 36 docs/JSON files unformatted (docs and Lighthouse data only, no code)                                                                                                                                                                  |

Not run: nothing on real hardware (see 9). The e2e runner needs about 13 minutes and a Chromium; run it from a clean checkout.

## 6. Evidence

One bundle outside the repository (`docs/EVIDENCE.md` explains why): screenshots at 390, 360 and 1440 with
full-resolution originals, the quote journey, Manager, Growth, six resident states, recordings, Lighthouse JSON,
an `INDEX.md`. **Everything in it is local demo evidence**; there is no hosted evidence.

## 7. Performance (honest)

Home LCP is **2.85 s against the 2.5 s target: not met, not waived.** Measured with Lighthouse simulated mobile
throttling against a local server; real Cloudflare latency and a real phone are unverified. The remaining gap is bytes
before the hero finishes. Next steps in order: mobile-cropped hero variant (about -0.3 s, needs the media pipeline
extended), smaller service/gallery thumbnails at source (about -0.45 s), cache and compression headers for
`/uploads/*` and `/demo-assets/*`. The quote and community pages were re-excluded from deferred hydration after the
numbers above, so **their LCP has not been re-measured**; re-measure with PageSpeed Insights once hosted.
Detail: `PERFORMANCE.md`.

## 8. Known limitations

- Lost answer followed by an edited resend can store two inquiries (documented in `E2E.md`).
- Status-link `#token` is lost at the staging login bounce.
- Pages `_redirects` shell returns 200 for a missing `/community/*.png`.
- Manager > Website should show a "saving your new service" hint while a service has no permanent id yet (not built).

## 9. Hosted acceptance still required (not observed)

Pages CMS behaviour and the stale-draft case; whether the id-assigning bot commit triggers a second Cloudflare
build; whether Workers Builds exposes the Cloudflare token to the schema gate (set `GATE_STRICT=true` once the first
real run shows `schema gate ok`); the real dashboard build command (the documented `npm ci` cannot work with only
`bun.lock`); `_headers`, CSP in Safari, real Turnstile; real D1 under concurrency; applying 0006 and 0007;
a real iPhone (keyboard, sticky nav, `.ics`, `sms:`, PWA); live role isolation; production `RATE_SALT`.
Step-by-step with expected values: `HOSTED-ACCEPTANCE.md` (this is the one checklist; Cowork's items are merged into it).

## 10. Business inputs needed from the owner

Approved service prices and vehicle-specific prices, inclusions, extras, travel policy and mileage rate / included
miles, ZIP coverage, authentic hero and Bob photos, approved logo (unlocks header logo, manifest icon and flyer
logo), review verification and a review link, an authentic Thorough Clean photo and a Meet Bob portrait and biography.

## 11. Cowork deploy and rollback plan (summary; commands in `HOSTED-ACCEPTANCE.md` sections 3 to 5 and 11)

1. Owner authorizes the push of the release commit to the engineering branch (not done).
2. Read-only first: confirm `schema_meta.version` and the "Where am I?" query; take a Time Travel bookmark and note `inquiry_rows`.
3. Rehearse the gate read-only: `check-schema-gate.mjs --require 7` against the real database.
4. Apply 0006 then 0007 with the Wrangler migration runner (not console paste), verify with the listed queries.
5. Let the staging build run (gate passes), then run the acceptance checklist with submissions and notifications still disabled.
6. Roll back: redeploy the previous Worker version (compatible with the new schema because migrations only add), and only if needed restore the Time Travel bookmark or apply the rollback SQL in reverse order (read the data-loss warning in each rollback file first).
7. Production is a separate release with its own written authorization.

Existing data preservation: migrations only add; seeded data at each earlier schema survives the later migrations
(tested); delete cascades and what they remove are documented in `DATABASE.md`.

## 12. Authorizations and credentials required

Owner's written authorization for: the push, applying migrations, any change of `SUBMISSIONS_ENABLED` or
`PUSH_ENABLED`, and production. Cowork needs Cloudflare dashboard access to the staging account and the staging
owner access key. No secret is stored in the repository.
