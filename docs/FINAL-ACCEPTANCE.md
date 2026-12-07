# Final acceptance handoff (for Cowork) — browser-only

Nothing here has been deployed or run against real Cloudflare services. Local tests use in-memory stand-ins (see "What was and was not tested").

## 0. Before ANY push to the engineering branch
Workers Builds deploys every push. The new Worker REQUIRES migrations 0003, 0004 and 0005 (guarded by `schema_meta` / `REQUIRED_SCHEMA = 5`; an outdated database makes the Worker answer 503 "temporarily unavailable" instead of writing partial data).
1. Record the live deployment commit and run the "Where am I?" query in `docs/MIGRATION-HANDOFF.md` on `bobs-detail-db-staging`.
2. Apply the missing migrations IN ORDER (0003, 0004, 0005) with the exact SQL and verification queries in `docs/MIGRATION-HANDOFF.md`. Keep `SUBMISSIONS_ENABLED = "false"` throughout.
3. Verify (queries in that file), then tell Claude "migrations applied"; only then is the branch pushed.
4. After the deploy: `GET /api/owner/health` (More > System health) must show schema ok and Turnstile secret "configured" (which does not prove it is valid).
Rollback: `worker/migrations/rollback/000N_down.sql` (emergency only) or Deployments > roll back the Worker (the previous Worker keeps working against the new schema).

## 1. Live acceptance checklist (staging; fictional data only)
A. Public site: home, services, gallery, about, partnerships, quote render on a phone; sticky Call/Text/Get a Quote bar hides while typing; no horizontal scroll.
B. Prices: staging shows $75 / $125 / $175 with no "estimate" wording; production build with `pricesConfirmed:false` shows none.
C. Quote submission (open the window only for this test, then close it): success shows a reference only after storage; retry creates no duplicate; with submissions closed the form says it is not accepting requests and offers call/text.
D. Partnerships page: Call and Email Bob visible first; form optional; a form submission is stored as a partnership.
E. Owner sign-in; Inquiries: search by name, phone in two formats, email, reference, organization; Load more; filters Completed vs Closed vs New; website vs "Added by you".
F. Manual records: add a customer (phone/text/social/referral/in-person) and a prospect with only a name; both appear and are labelled "Added by you".
G. Partnership: stages (Prospect identified ... Not proceeding), follow-up date shows on Home as due/overdue; notes, arrangement, previous service days; "Copy quote link" then submit a quote through it: the inquiry is attributed; complete it with an amount: partnership shows completed count and ACTUAL revenue only; estimates never counted.
H. Customer history: a returning phone/email shows earlier inquiries with "may be the same customer" wording; a same-name-only record does not match.
I. Completion details save; CSV export downloads, formula cells are prefixed with a quote; manual delete asks for confirmation and writes an audit row.
J. More > Growth: three sections (My partnerships, Find new partners, Promote your business); five researched organizations labelled "Researched · not contacted"; phone conflicts shown, no call link; messages copy; "Save to My partnerships" creates one record. (The AI prompt, ChatGPT link and calculators were removed.)
K. Retention card: shows current source (env/owner); do NOT change staging retention without authorization.
L. Anonymous/reviewer refusals: `/manager/`, `/api/owner/*` refused as before; sign-out and key rotation end sessions (`docs/STAGING.md`).
M. PWA: install, offline page, no customer data cached.
N. Notifications (only when authorized): `docs/NOTIFICATIONS.md` (secret names `VAPID_PRIVATE_JWK`, `VAPID_PUBLIC_KEY`, `VAPID_SUBJECT`, `PUSH_ENABLED`).

## 2. Hosted Pages CMS acceptance (cannot be proven locally)
See "To verify in the hosted Pages CMS" in `docs/CONTENT-GUIDE.md`: hidden string service id saves and keeps existing ids; a new service saves with an empty id; patterned optional fields accept empty; an empty announcement end date stays empty; image thumbnails for `/demo-assets` and `/uploads/work`; Growth/partnerships "Direct contact" text saves.

## 3. Open items needing owner decisions
- Logo approval: Manager header/sign-in/PWA icons use the text wordmark until `media.json approvedUploads` includes the logo and the asset register is updated (`docs/asset-register.md`, `docs/PWA-DEVICES.md`).
- Production price approval (`pricesConfirmed`), production retention policy, partnership page claims (insurance etc. are never asserted).
- Repository privacy, key rotation, final cleanup: `docs/PRIVATE-REPO-READINESS.md`, `docs/STAGING.md`, `docs/HANDOVER.md`.

## 4. What was and was not tested
Local (real code, stand-ins): Vitest (unit + Worker against an in-memory SQLite D1 shim applying every migration); Playwright flows `e2e/live-flow.cjs` (production build, real Worker code, mocked Turnstile, in-memory D1) and `e2e/mobile-flow.cjs` (demo build); public-output scan. NOT tested against real Cloudflare D1, Access, Turnstile, Workers Builds, Web Push, the hosted Pages CMS, or a real phone.
