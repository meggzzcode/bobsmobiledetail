# Customer Opportunities: hosted-acceptance addendum (Cowork)

This document **adds to, and does not replace**, `docs/HOSTED-ACCEPTANCE.md` (the master checklist; its stop conditions in section 17 still apply). Details of the feature: `docs/CUSTOMER-OPPORTUNITIES.md`.

**Cowork performs no live action (push, merge, migrate, deploy, setting change) for this enhancement until the owner authorizes this integration in writing.**

## 1. Integration baseline and branch coordination

- Branch `customer-opportunities`, local only, on top of `rc-final-cycle` (`4a38028`); final commit hash: pending (the owner/lead records it).
- Never push this branch, or merge it, into any branch connected to a deployment (the staging Worker's Workers Builds branch, Pages, Lovable) before release coordination completes. A push to a deployment-connected branch triggers a build, and a build of this branch needs schema 8.
- Sequencing: first finish hosted Batches 1-9 of `docs/HOSTED-ACCEPTANCE.md` and the pending appointment-date fix on the frozen candidate (schema 7). Only then, with owner authorization, integrate this branch.

## 2. Pending migrations

Staging was last reported at schema 5. Expected order: 0006, then 0007 (still pending from the master checklist; re-read the target first, section 4 there), then **0008 => required schema 8**. Do not apply 0008 by itself against a database below 7. Apply through the tracked runner as in the master (`wrangler@4.170.0 d1 migrations list|apply ... --remote -c worker/wrangler.staging.toml`) and run the verification queries in `docs/MIGRATION-HANDOFF.md` (0008 section: version 8, both tables exist and are empty).

## 3. Gate requirements

`GATE_D1_TOKEN` (D1 read, build secret) must be present; deploy command `npm run deploy:gated`. The gate must show version 8 before the Worker deploys, and must fail closed (build stops, previous Worker keeps serving) against a version 7 database. Test the fail-closed case only if the master allows it, never by weakening the gate.

## 4. Safe publication sequence

1. Owner authorization recorded. Staging backup/bookmark noted (Time Travel is exceptional, see master section 11).
2. Confirm database at 7 and the old Worker healthy.
3. Apply 0008 (database first, additive). The old schema-7 Worker must keep working.
4. Push/merge the integration branch only to the agreed deployment branch; the gated build runs and deploys.
5. Smoke: sign in as owner, `/manager/opportunities/` loads (empty), Home unchanged, `/api/owner/opportunities/summary` answers 200 as owner. Submissions and push remain `"false"`.

Rollback: roll forward through Git (redeploy the schema-7-compatible Worker with unchanged `[vars]`) and **keep** the additive tables. Dropping them (`worker/migrations/rollback/0008_down.sql`) destroys the owner's opportunity decisions and restrictions, so use it only if the owner agrees, and only after a schema-7 Worker is live (a schema-8 Worker answers 503 `schema_outdated` against version 7).

## 5. Staging scenarios (fictional data only)

Create fictional customers (clearly fake names, `.example` emails, fictional phones) with dates relative to today. Staging settings can be tightened to the minimum thresholds to reach states quickly.

- Returning: completed job 100 days ago appears; 20 days ago does not.
- Maintenance: recurring-care interest plus job over threshold appears; without the interest does not.
- Quote: a communicated quote shows the communicated price (not the estimate); an uncommunicated quote does not appear.
- Vehicle, partner (visit history), review (needs the review destination configured), referral (two completed jobs).
- A future follow-up date on the record hides the reason; saving an appointment resolves it, and cancelling the appointment does not bring it back.
- Same name with different phone and email stays separate and shows "possible related records"; same name and same phone is one card.
- Restrict a customer: gone from opportunities, still present in Inquiries and Schedule. Allow again: returns.
- Delete a test inquiry: its state and restriction rows are gone (check with the master's SQL access; read-only query by id).

## 6. Owner and reviewer isolation

- Owner session: all opportunity routes work.
- Reviewer session and signed-out: every `/api/owner/opportunities*` route is refused (no data in the body). A POST without the CSRF/origin protections is refused.
- Confirm the page and responses carry the no-store and noindex headers like other `/manager/*` pages (master section 7).

## 7. Persistence and duplicate-action tests

- Mark as reached out, reload, sign out and in: still handled, does not return.
- Dismiss: same. Snooze to tomorrow: hidden today; check on the date or with the snooze set to today's date for a reload test.
- Double-tap Mark as reached out (and a slow connection): one state, no error; a repeated identical request is a no-op.
- Open Call, Text and Email links without confirming: nothing recorded.
- Change a setting (e.g. quote days), reload: persists; Restore defaults works.

## 8. Real-device checks (iPhone Safari and installed PWA)

Cards readable at 320-390 px; bottom navigation never covers the action buttons; touch targets comfortable; Call, Text and Email open the phone's own apps; the confirm and snooze sheets can be completed and closed; Home count line wraps cleanly; VoiceOver reads filters, cards and the actions with the customer name.

## 9. Cleanup

Delete all fictional customers created for this test through the app; confirm the opportunity tables hold no rows for them; restore any changed settings; confirm `SUBMISSIONS_ENABLED` and `PUSH_ENABLED` remain `"false"`; record results in the master checklist's evidence section without any customer data.
