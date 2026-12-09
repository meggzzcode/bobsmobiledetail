# Release-candidate report (final autonomous completion cycle)

**Decision: ready for controlled hosted acceptance. Not production-ready.** Nothing has been pushed, deployed, migrated
or enabled. `SUBMISSIONS_ENABLED` and `PUSH_ENABLED` stay false. No claim here rests on hosted CMS behaviour, a real
iPhone, live role isolation or a deployment: none has been observed.

## B. Release identity

> **Customer-opportunities branch note:** on the `customer-opportunities` branch the required schema is 8 (migration 0008); the frozen candidate described in this document remains at 7. See `docs/CUSTOMER-OPPORTUNITIES.md`.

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

## D2. Final clarifications (addendum to the cycle)

**Duplicate inquiry after a lost answer (final implementation and evidence).** Scenario: the Worker stored the inquiry, the
answer never reached the phone, the customer edits something and sends again. The browser keeps one attempt id in memory
for the session. An unchanged resend is a replay: the Worker returns the original reference and stores nothing new. An
edited resend under the same id gets a plain 409 `conflict` that reveals no reference or detail. The form then shows an
"earlier request" panel with two plain choices: **Keep the earlier request** (replays the original answers under the same
id: one inquiry, the original reference) or **Send as a new request** (a fresh id: a deliberate second request). A customer
who really wants two separate requests (another vehicle, a family member) therefore still can: a new form visit uses a new
id, and "Send as a new request" is always offered. Evidence: `worker/test/duplicate-submission.test.ts` (replay returns
the original reference, conflict reveals nothing, one stored row), `src/test/quote-flow.test.tsx` (both choices),
`e2e/quote-server-errors.cjs` (real Worker code: unchanged resend, keep earlier, send as new). Known residual: a page
reload loses the in-memory id (by design, no customer data in browser storage), so re-entered details after a reload are
a second inquiry that Bob can recognise by phone number.

**Other quote dispositions.** Upgrade integrity: services carry a scope parsed from the owner's focus text, and the
recommendation and the upgrade respect it (no Exterior to Thorough Clean upgrade offered as "more of the same", inside and
outside never answered with an interior-only service); the selection is never changed for the customer, a coverage note
explains a mismatch. Estimate accuracy: subtotal plus "Travel: to be confirmed" when travel is unknown, a complete total
only for included, flat or ZIP-based travel; the Worker recomputes every price (409 `pricing_changed` on drift) and stores an
immutable snapshot. Summary editing: edit vehicle, service or timing from the summary; "Back to summary" can no longer send
the request (distinct button keys, regression test plus e2e). Validation: phone and email rules are literally shared by site
and Worker (`src/shared/inquiry.ts`) and a refused field maps to the right form field. Hydration: the quote, partnership and
community pages hydrate immediately (tests guard it); other public pages defer scripts until after the first paint.

**Service identity.** Owners work with service names; relationships keep permanent ids. A rename now carries into extras,
suggested upgrades and gallery links, a stale second editor cannot silently replace an assigned id when the name is
unchanged, and duplicate names never resolve to a service (details and exact limit in `FINAL-WEBSITE.md`).

**Private status link.** Token kept for its own tab only, replaced at once by a newer link, cleared by an invalid, expired
or revoked answer, never in a URL, log or analytics (`COMMUNITY-LINKS.md`). Safari behaviour is a hosted real-device check.

**Smaller refinements.** Returning-customer wording rewritten in plain words (a matching phone or email still does not
prove identity); one Call/Text pair on quote pages (the compact footer; the in-form duplicates were removed); a confirmed
community appointment shows the community's default parking text when the visit has none; the Manager header shows the
logo with the same approval rule as the public site (visible in demo and staging previews, hidden in production until Bob
approves it); fixed bars were checked against focused fields on 390x430 and 320x400 viewports on the quote journey, and the
Manager keyboard check remains in `mobile-flow` (no covered field or action found).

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
| vitest                                  | 78 files, 1493 passed, 1 skipped (manager-branding icon test: the logo is not approved, so the manifest icon stays unset)                                                                                                                         |
| `npm run test:e2e`                      | 10 of 10 scripts pass: mobile-flow, manager-detail-pages (demo and live), community-links (Pages emulation and staging Worker), live-flow, community-owner-flow (16 scenarios), quote-server-errors, quote-scenarios (demo and staging live form) |
| Additional scripts run by their authors | quote-behaviour, quote-travel (three travel policies), owner-quote-flow (axe 390/320/1440)                                                                                                                                                        |
| `build:static`, `check:public-output`   | pass                                                                                                                                                                                                                                              |
| axe                                     | 0 violations at 390 and 1440 on audited screens; no horizontal overflow at 360 and 320 (area agents' runs)                                                                                                                                        |
| prettier                                | pre-existing unformatted docs and Lighthouse JSON only                                                                                                                                                                                            |
| Performance                             | see `PERFORMANCE.md`: home LCP 2.78 s (target 2.5 s, **not met**), /our-work/ 2.18 s (met), /request-quote/ 3.28 s (**not met**, deliberate trade for immediate hydration; hosted measurement decides)                                            |
| Security                                | `AUDIT-BACKEND.md`, `FINAL-BACKEND.md`: defects above fixed with regression tests; notifications stay generic; unsupported deploy routes prohibited in the docs                                                                                   |

The e2e scripts need Chromium and about 15 minutes. Safari/WebKit and real devices were not available.

## G. Remaining items, classified

There is **no known local engineering blocker**; nothing in the first group is open.

**1. Local engineering blockers that must be resolved now:** none.

**2. Hosted verification that Cowork must perform** (single checklist `HOSTED-ACCEPTANCE.md`): Workers Builds exposing
`GATE_D1_TOKEN` and the gate failing closed on the real database; whether the id bot's commit triggers a rebuild; stale CMS
drafts and the rename cascade in the hosted editor; Pages routing rules; CSP in Safari and Chrome; real Turnstile; real D1
concurrency; role isolation on the real Access/session setup; media in a private repository; real-clock deadline expiry;
home and quote-page speed with PageSpeed Insights (local simulated numbers: home LCP 2.78 s against the 2.5 s target, quote
3.28 s a deliberate trade for immediate hydration, our-work 2.18 s met; next steps in `PERFORMANCE.md`).

**3. Real-device checks that need the owner:** the quote journey, Manager (installed to the home screen) and a resident
status link on a real iPhone in Safari (keyboard, sticky bars, refresh of the status page, `sms:`/`tel:`, calendar file);
printing a flyer and scanning its QR; push permission only after the owner authorizes notifications.

**4. Business information and assets Bob must confirm:** approved prices and vehicle-specific prices, inclusions,
travel policy, mileage rate and included miles, ZIP coverage, the approved logo, an authentic hero photograph, a real
portrait and short introduction, a real Thorough Clean photo, the review link and verified reviews, confirmation of the
business details.

**5. Minor nonblocking limitations (no further development):** a reload after a lost answer cannot recognise the earlier
attempt (documented); `/community/<id>` without the trailing slash is a 404 on Pages (the staging Worker serves it); a stale
editor tab that also renames the item it saved back cannot get its id restored (a new id is assigned; earlier records keep
their snapshot); unused shadcn files and packages (install weight only); pre-existing unformatted docs and about 35
react-refresh lint warnings.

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

Release requirements for automatic CMS and media publication (Bob must be able to edit without a developer):
the two workflows `ensure-ids.yml` and `process-media.yml` must run on the branch the site is built from (they list the
engineering branch and `main`); the Workers Build must rebuild after the bot's commit (observe it, do not assume it); the
CMS needs write access to the content repository; media upload limits and private-repository behaviour are acceptance
items 9 and 18.4. If a platform limit prevents any of this, report the exact limit; do not introduce another CMS.
Data preservation: take the recovery point before the migration (section 11), apply only additive migrations, confirm row
counts before and after. Pending migrations for staging: 0006 and 0007 (recheck the real version first). Required
credentials: Cloudflare dashboard access to the target account, `GATE_D1_TOKEN` (D1 read only) for the build, the staging
owner access key; none is stored in the repository.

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

## Final addition: Help & Support (supersedes the earlier freeze at 743e4a0)

The release candidate is now the commit tagged `rc-final-cycle` (`git log -1 --format=%H rc-final-cycle`, subject
"Release candidate: Help & Support, final freeze"). It contains everything frozen at `743e4a0` plus one authorized addition:
a private Help & Support page in the Manager (More > "Help & Support", route `/manager/help`). `743e4a0` (and an unpublished intermediate commit `057f1cd`, whose Help text tripped the production
build's no-dollar-figure-while-prices-unconfirmed guard) are NOT the release candidate; nothing should be published or
deployed from them.

- Six collapsed categories (Customers & quotes; Appointments & scheduling; Updating your website; Growing your business;
  Using the app on your phone; Something isn't working), a search box, and links only to Manager screens that exist. Wording
  lives in `src/features/manager/help-content.ts` (types in `help-types.ts`, page in `HelpCenter.tsx`); no new dependency,
  migration, service or analytics. No support email, phone or response promise is included (the app's existing "ask your
  website helper" wording is used).
- Same protection as every Manager page: the Worker's `/manager` and `/manager/*` guard covers `/manager/help` (tests added
  for signed-out, reviewer and owner), Cloudflare Access protects it in production, and it is noindex like the rest.
- Tests: `src/test/manager-help.test.tsx` checks the six categories, unique ids, valid link targets, that every quoted button
  or screen name exists in the app or the editor configuration, that no technical words or support promises appear, and that
  categories start collapsed, open on tap, search and open from an address.
- Wording about website publication timing, permanent service ids and the editor's behaviour is deliberately cautious ("wait
  a few minutes", "ask your website helper after an hour"): hosted acceptance (sections 8, 9 and 18.4) has not verified
  them yet. Notifications are described as working only once set up; they are not set up on staging.
- Evidence: Help and the More list at 390, 360, 320 and 1440 px (collapsed, one open, search, empty search, all open, no
  sideways scroll, every link loads) are in the scratchpad `evidence-final/help/`; the rest of the review pack is unchanged.
- Hosted check added as HOSTED-ACCEPTANCE 18.5.

## Post-acceptance fixes (supersede 8c1783a)

Authorized by the owner after Cowork's first hosted-acceptance findings. The release candidate is the commit tagged
`rc-final-cycle`; `8c1783a` (published to the `rc-final-cycle` branch) is superseded.

1. **Customer appointments never loaded on a live Worker (Cowork-confirmed, material).** The inquiry page asked for about a year of
   schedule in one request; the Worker accepts at most 62 days and answered 422, so a customer with a confirmed appointment saw
   "There is no appointment on your schedule for this customer" and could not cancel or finish it from there. The page now asks
   in 56-day pieces and merges them (`loadScheduleSpan`, `useScheduleSpan`), and only for customers (not partnerships). The
   Worker's 62-day limit is unchanged. A regression test drives the real Worker (`worker/test/live-client-contract.test.ts`);
   demo builds have no such limit, which is why the demo tests missed it.
2. **Photo alignment (owner request).** Our Work now uses an even grid of equal 4:3 frames (was staggered columns) and the
   homepage "Our Work" row uses one equal-sized row of frames. Photos are cropped to the frame with the subject centred; the
   full photo still opens when tapped. A very small source photo is now enlarged to the frame width, so use photos of at least
   about 600 px wide.
3. **Intermittent e2e failure: diagnosed and fixed (test-side).** `live-flow` sometimes timed out waiting for the "Maple Court
   Apartments" heading after Save partnership. Cause: the pages are prerendered, and the script filled the form before the app
   had attached; hydration then reset the typed organization, so the partnership saved with only the contact name and its
   heading read "Casey Manager" (reproduced: 4 of 4 when typing before hydration). The script now waits until React owns the
   page after every navigation on pages that hydrate at once (`arm()`/`hydrated()` in `e2e/live-flow.cjs`). Product note: on a
   slow connection a person can likewise type into the prerendered form before the app loads and lose that text; this is the
   same known limitation as the first-tap note, not changed here.
4. **Intermittent unit-test failure: diagnosed and fixed (test-side).** `worker/test/duplicate-submission.test.ts` ("an id the
   server has never seen reveals nothing") read the "first" inquiry with `ORDER BY created_at`; two inquiries stored in the
   same millisecond tie, and the descending index returns ties newest first. The test now orders by `created_at, rowid`
   (reproduced with a frozen clock: fails before, passes after). No product code changed for either failure.
5. Help accessibility (axe, screen reader, real iPhone), the 35 lint warnings and the one skipped test are unchanged.

## Frozen commit

Verified (before the Help addition) from a fresh clone and a fresh install at `a6019e5` (tsc, eslint 0 errors, build, public-output, vitest 78 files /
1493 passed / 1 skipped, `npm run test:e2e` 10 of 10 scripts). Honest note on the e2e run: the first full run of that clone
used a non-default `E2E_PORT_BASE=4960` and `live-flow` and `community-links` (staging) failed at sign-in and the first API
call; the cause was not isolated (port choice or the sandbox, nothing in the product failed in the other eight scripts). The
same commit then passed all 10 scripts on the default ports (4890 to 4893), which is the documented way to run them. The
freeze commit (this file's commit, documentation only, tagged `rc-final-cycle`) is the release candidate:
`git log -1 --format=%h rc-final-cycle`. No performance-relevant file changed after the measurements in `PERFORMANCE.md`
(the later edits are the Manager header logo rule, quote-page link removal, wording and the Worker's parking fallback), so
those numbers stand; hosted re-measurement is still required. After this point only genuine hosted-acceptance defects
reopen development.
