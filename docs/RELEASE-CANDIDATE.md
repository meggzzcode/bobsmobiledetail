# Release-candidate report (final autonomous completion cycle)

**Decision: ready for controlled hosted acceptance. Not production-ready.** Nothing has been pushed, deployed, migrated
or enabled. `SUBMISSIONS_ENABLED` and `PUSH_ENABLED` stay false. No claim here rests on hosted CMS behaviour, a real
iPhone, live role isolation or a deployment: none has been observed.

## B. Release identity

- Local branch `community-scheduling` (integrated line), frozen at the commit recorded in the "Frozen commit" line at the
  end of this file (the commit that contains this report; tests below ran on the tree before it, which differs only in
  documentation).
- Previously deployed baseline: `a8a4590`. Engineering branch remote head is still `a8a4590` (not pushed).
- Working tree clean at freeze. No migration was added in this cycle: `REQUIRED_SCHEMA = 7`, migrations 0001 to 0007.
- Previous milestone docs still apply where this file does not override them.

## C. Product completion (what exists)

Public website (approved composition, labelled demo imagery, text wordmark until the logo is approved); three-step
quote with live vehicle-specific estimate, upgrade and extras, travel states, durable server-side submission, duplicate
protection and recovery; Business Manager (Home, Schedule, Inquiries, More, plus Website and Grow My Business) with
status-aware inquiry detail, owner price preparation, appointment creation, completion and customer history;
community scheduling (proposed then confirmed visits, resident requests and bookings, private status links);
Growth (partnerships, finding partners, promotion with flyers and QR); independent website editing through Pages CMS with
permanent ids and a media pipeline; staging Worker with session sign-in; schema safeguards.

## D. Corrections made in this cycle

Defects and usability weaknesses fixed (details and classification in `FINAL-QUOTE.md`, `FINAL-MANAGER.md`,
`FINAL-GROWTH.md`, `FINAL-WEBSITE.md`, `FINAL-BACKEND.md`):

| Area                | Fixed                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| ------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Quote               | A lost answer followed by an edited resend no longer becomes a silent second inquiry: the server answers a conflict (revealing nothing), the form offers "Keep the earlier request" (same id, one inquiry, original reference) or "Send as a new request" (deliberate second one). A real bug found by the new scenario: tapping "Back to summary" could SEND the request (one DOM button reused); fixed with distinct keys and a regression test. Recommendations now carry a scope: exterior is never "upgraded" to an interior-only service, mixed needs get "Bob can recommend the right combination", a mismatch gets a note and never changes the selection. Estimate wording follows the travel state (subtotal plus "to be confirmed", or a complete total when travel is included, flat or ZIP-zone). Vehicle examples; make/model never overrides the category; duplicate "Optional" labels removed; one Call and one Text action in the acknowledgment; photo prompt reworded; server field errors map to fields. Phone validators are literally shared client/server (the earlier "valid phone beside an error" was the e2e's injected rejection) |
| Manager             | Server-enforced status rules: "Appointment agreed" needs a confirmed appointment (409 `needs_appointment`); agreed cannot move back while one exists; Completed with no appointment stays possible for unscheduled work; cancelling the last confirmed appointment returns the record to Quote provided or Contacted. The status sheet routes into Arrange appointment or Complete job. Inquiry detail: compact summary then contact and next step (first action 1415 px to 818 px, others 1042-1184 px to 675 px on a 390 px phone). Home: counts and community decision above Today, "Needs a response" renamed "Contacted or quoted" to match the real filter. Directions work without a phone number. Itemized total no longer contradicts an all-inclusive price. Completion wording per directive                                                                                                                                                                                                                                                                                                                                                       |
| Community           | Resident wording matches stored status ("Request a time"/"Decision by"/"Provisional" vs "Book a time"/"Book by"/confirmed); the Worker now enforces the suitability acknowledgment (422); status page survives refresh (tab-scoped sessionStorage, token cleared when invalid); visit cancel returns residents' agreed records; flyer URLs are no longer clipped and exported flyers' QR codes decode to the printed address; Find new partners shows researched opportunities first; the sixteen community scenarios run end to end with the resident-visible status at each step                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| Website management  | One editing page in the agreed order; no unverifiable deep links; honest publication wording; "Finishing your new service" note; ids: invalid JSON no longer reports "all ids present", malformed ids are repaired, both workflows watch the engineering branch and `main`, extras and upgrades take service names (resolved to ids at build, fail closed); every money field in the CMS is dollars-only                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| Backend and release | Status link survives the staging sign-in bounce (fragment carried by the browser, never seen by the server; strict `next`; query kept); Pages routing returns real 404s for missing `/community/*` files (exact-shape rules, emulator-verified); schema gate fails closed (only a local opt-out, refused in CI); build/deploy commands reconciled to the Bun lockfile (`bun install --frozen-lockfile && npm run build:staging`, deploy `npm run deploy:gated`); one rollback procedure (redeploy from Git with submissions and push still off); owner-path spelling bypass (`/%6Danager/`, `/MANAGER/`) and malformed percent-escape 500 fixed                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |

Already correct (verified, not changed): pricing core and snapshots, media workflow and limits, owner/reviewer isolation,
sessions, CSRF, Turnstile fail-closed, rate limiting, CSV safety, generic notifications, scheduling concurrency design
(including DST), duplicate-key rule (409 on a reused key with different content).

## E. Self-review

I viewed the rendered demo as a customer and as Bob (quote step 2 with recommendation and upgrade, inquiry detail for a
completed record, resident proposed-visit page) and exercised the flows through the e2e scripts. Findings: the screens
read simply and consistently with the frozen identity. One earlier evidence image appeared to show two services selected
at once; I could not reproduce it (selected state and estimate agree, checked by reading the inputs), so I treat it as a
capture taken mid-transition and replaced it. Integration defects found only after merging: the deferred script start
lost taps on the quote form (fixed, interactive pages hydrate immediately), several e2e scripts needed to wait for the
rendered step or use distinct test data. Full-page screenshots show the sticky bars across content; that is a capture
artifact, not an obstruction (the Manager agent checked real viewport behaviour).

## F. Engineering results (clean checkout of the commit before the report, see the log lines below)

| Check                                   | Result                                                                                                                                                                                                                                            |
| --------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| tsc                                     | clean                                                                                                                                                                                                                                             |
| eslint (src, worker, scripts, e2e)      | 0 errors (about 35 pre-existing react-refresh warnings)                                                                                                                                                                                           |
| vitest                                  | 78 files, 1484 passed, 1 skipped (manager-branding icon test: the logo is not approved, so the manifest icon stays unset)                                                                                                                         |
| `npm run test:e2e`                      | 10 of 10 scripts pass: mobile-flow, manager-detail-pages (demo and live), community-links (Pages emulation and staging Worker), live-flow, community-owner-flow (16 scenarios), quote-server-errors, quote-scenarios (demo and staging live form) |
| Additional scripts run by their authors | quote-behaviour, quote-travel (three travel policies), owner-quote-flow (axe 390/320/1440)                                                                                                                                                        |
| `build:static`, `check:public-output`   | pass                                                                                                                                                                                                                                              |
| axe                                     | 0 violations at 390 and 1440 on audited screens; no horizontal overflow at 360 and 320 (area agents' runs)                                                                                                                                        |
| prettier                                | pre-existing unformatted docs and Lighthouse JSON only                                                                                                                                                                                            |
| Performance                             | see `PERFORMANCE.md`: home LCP 2.78 s (target 2.5 s, **not met**), /our-work/ 2.18 s (met), /request-quote/ 3.28 s (**not met**, deliberate trade for immediate hydration; hosted measurement decides)                                            |
| Security                                | `AUDIT-BACKEND.md`, `FINAL-BACKEND.md`: defects above fixed with regression tests; notifications stay generic; unsupported deploy routes prohibited in the docs                                                                                   |

The e2e scripts need Chromium and about 15 minutes. Safari/WebKit and real devices were not available.

## G. Remaining limitations

| Item                                                                                                                                                                                                                                  | Class                                                                                                      |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| Home LCP 2.78 s and quote-page LCP 3.28 s on the lab link                                                                                                                                                                             | Hosted acceptance requirement (re-measure with PageSpeed Insights); optional follow-up in `PERFORMANCE.md` |
| Everything in `HOSTED-ACCEPTANCE.md` (Workers Builds token for the gate, bot-commit rebuild, stale CMS drafts, Pages rules, CSP in Safari, real Turnstile, real D1 concurrency, real iPhone, role isolation, media in a private repo) | Hosted acceptance requirement                                                                              |
| Approved prices, inclusions, travel and mileage, ZIP coverage, logo, hero and Bob photos and bio, review link and verification, Thorough Clean photo                                                                                  | Production business-input requirement                                                                      |
| A page reload after a lost answer loses the in-memory attempt id (answers are not stored in the browser by design), so re-entered details become a second inquiry the owner can see by phone number                                   | Nonblocking limitation                                                                                     |
| A hand-trimmed `/community/<id>` without the trailing slash is a 404 on Pages (the staging Worker serves it)                                                                                                                          | Nonblocking limitation                                                                                     |
| Stale second CMS editor tab could save a new service back without its id (the id job then assigns a different one)                                                                                                                    | Hosted acceptance requirement                                                                              |
| Unused shadcn files and npm packages (install weight only)                                                                                                                                                                            | Nonblocking limitation                                                                                     |
| Pre-existing unformatted docs                                                                                                                                                                                                         | Nonblocking limitation                                                                                     |

There is **no known local release blocker**.

## H. Evidence

One bundle outside the repository (see `EVIDENCE.md`): earlier audit screenshots, this cycle's changed screens per area
at 390 and 1440 (quote, Manager, Growth and resident states, exported flyers, Website page), recordings, Lighthouse
reports, an `INDEX.md`. **All local demo or local Worker integration; there is no hosted evidence.** No access keys or
real customer data are in it.

## I. Deployment (one Cowork handoff)

The single authoritative procedure is `docs/HOSTED-ACCEPTANCE.md` (sections 1 to 5 and 11, plus 17 stop conditions).
In outline: read the target and schema first (read-only); take a recovery point; rehearse the gate read-only
(`--require 99` must fail, `--require 7` must pass); apply only the pending tracked migrations (staging was last
reported at schema 5, so 0006 then 0007; recheck first and follow the decision table); run the build with the gate
(`bun install --frozen-lockfile && npm run build:staging`, deploy `npm run deploy:gated`; never a hand-typed
`wrangler deploy` or the dashboard Deploy button); smoke test; keep submissions and notifications off.
Rollback: redeploy the previous compatible Worker from Git with the current `[vars]` so submissions and push stay off;
the additive database stays; database restore is exceptional and may lose newer records. Existing data is preserved:
migrations only add, and data seeded at each earlier schema survives the later ones (tested).

## J. Hosted acceptance

Single checklist: `docs/HOSTED-ACCEPTANCE.md` (section 18 merges the quote, Manager, Growth and website items).

## K. Business inputs needed from Bob

Approved service prices and vehicle-specific prices; real service inclusions; extras; travel policy, mileage rate and
included miles, ZIP coverage; the approved logo; an authentic hero photograph; a real portrait and short introduction;
real Thorough Clean photo; review link and verified reviews; confirmation of service area and business information.

## L. Authorizations still required

Owner's written authorization for: pushing the release commit to the engineering branch; applying 0006 and 0007 to the
target database (done by Cowork with the tracked runner); any change of `SUBMISSIONS_ENABLED` or `PUSH_ENABLED`;
production. Cowork needs Cloudflare dashboard access to the staging account, a D1-read token named `GATE_D1_TOKEN` for the
build (never `CLOUDFLARE_API_TOKEN`), and the staging owner access key. No secret is stored in the repository.

## Frozen commit

Verified from a fresh clone at `2bcd2ea` (tsc, eslint, build, public-output, vitest 1484 passed / 1 skipped, e2e 10 of 10).
The freeze commit (this file's commit, documentation only, tagged `rc-final-cycle`) is the release candidate: `git log -1 --format=%h rc-final-cycle`.
After this point only genuine hosted-acceptance defects reopen development.
