# Domain-free staging (Cloudflare `*.pages.dev`)

**Status: code and configuration are prepared and tested locally. Nothing has been provisioned, authorized or deployed.** No domain, no paid service, no second host. Every step marked **[APPROVAL]** below needs the owner's explicit go-ahead first. Fictional customer data only.

## 1. Architecture

```
Tester browser ──HTTPS──> https://<project>.pages.dev
   │  (Cloudflare Access login, tester emails only)
   ▼
Cloudflare Pages
   ├─ static site (.output/public)
   ├─ functions/_middleware.ts   gate: valid Access JWT + tester allowlist on EVERY request
   └─ functions/api/[[path]].ts  forwards /api/* unchanged ──service binding "API"──┐
                                                                                    ▼
                                         Worker bobs-inquiries-staging  (no public URL)
                                         Origin · Turnstile · rate limit · Access JWT · allowlist
                                                                                    ▼
                                                                     D1 bobs-inquiries-staging
```

- The frontend keeps calling same-origin `/api/...`; nothing in the site changed for staging.
- The Worker is reused unchanged except two staging hardenings: `REQUIRE_ACCESS_FOR_PUBLIC` and an allowlist that now fails closed (an empty `OWNER_EMAILS` admits nobody — this was a real defect in the earlier build).
- The Worker has **no route and no `workers.dev` URL**; the service binding is the only door, and it carries no authorization of its own. Locally tested: gate → forwarder → real Worker (`worker/test/staging-gate.test.ts`).
- The Pages "Access policy" toggle protects **preview deployments only, not the project's own `*.pages.dev` hostname** (Cloudflare docs: pages/configuration/preview-deployments). So the gate lives in the app too and fails closed on every hostname and alias, whether or not an Access application covers it.

## 2. Environments

|                       | Demo                                      | **Staging**                                     | Production                                          |
| --------------------- | ----------------------------------------- | ----------------------------------------------- | --------------------------------------------------- |
| Select with           | default                                   | `VITE_APP_ENV=staging`                          | `VITE_DEMO_MODE=false` and no `VITE_APP_ENV`        |
| Inquiries             | simulated, nothing sent                   | **real Worker + D1**                            | real                                                |
| Manager data          | fictional samples                         | **stored inquiries**                            | stored                                              |
| Who can reach it      | anyone with the link                      | **allow-listed testers (Access + in-app gate)** | public site, owner via Access                       |
| Indexing              | noindex, robots Disallow                  | noindex, robots Disallow, `X-Robots-Tag`        | indexed (public pages)                              |
| Prices / owner photos | provisional prices labeled; uploads shown | same as demo (private preview)                  | **only when `pricesConfirmed` / `approvedUploads`** |
| Notifications         | none                                      | test devices only                               | owner devices                                       |

Staging cannot become production: `VITE_APP_ENV` wins over `VITE_DEMO_MODE`, and production requires `VITE_DEMO_MODE=false` with no override (`scripts/app-env.mjs`; tests in `src/test/app-env.test.ts`). The production content gates are untouched; `finalize-static` fails a production build that carries sample data, unapproved photos or unconfirmed prices. Staging also keeps the Worker's own launch gate: `SUBMISSIONS_ENABLED` ships `"false"`.

## 3. Repository changes

`scripts/app-env.mjs` (environment resolver) · `src/config/demo.ts` (`APP_ENV`, `STAGING`, `PRIVATE_PREVIEW`) · staging notice/banner · `functions/_middleware.ts`, `functions/api/[[path]].ts` · `worker/wrangler.staging.toml` · `REQUIRE_ACCESS_FOR_PUBLIC` and fail-closed allowlist in `worker/src` · `scripts/generate-vapid.mjs` · `npm run build:staging` · `.env.staging.example` · finalize/robots/noindex handling for staging · tests (`staging-gate`, `app-env`).

## 4. Setup (ordered) — all **[APPROVAL]**

Do these in the **owner's** Cloudflare account. Use the free plan. **Stop and report if any step asks for something paid.**

**0. Payment details.** Cloudflare's setup doc says Zero Trust onboarding "requires … entering your payment details" even on the Free plan, "but you will not be charged" (developers.cloudflare.com/cloudflare-one/setup/). Access is required for the owner login, so this is a **card-on-file requirement the owner must accept or decline before step 5**. No other step is known to need a card.

1. **D1.** `cd worker && npx wrangler d1 create bobs-inquiries-staging`; put the id in `wrangler.staging.toml`; `npx wrangler d1 migrations apply bobs-inquiries-staging --remote -c wrangler.staging.toml`.
2. **Turnstile.** Dashboard → Turnstile → add a widget named "Bob staging", hostname `<project>.pages.dev`. Site key → build variable; secret → Worker secret.
3. **VAPID keys (staging only).** `node scripts/generate-vapid.mjs`; public key → `VAPID_PUBLIC_KEY` in `wrangler.staging.toml`; private JWK → secret. Never reuse for production.
4. **Worker.** Replace `REPLACE_*` in `wrangler.staging.toml`, then:
   ```bash
   cd worker
   npx wrangler secret put TURNSTILE_SECRET   -c wrangler.staging.toml
   npx wrangler secret put ACCESS_AUD         -c wrangler.staging.toml   # after step 6
   npx wrangler secret put OWNER_EMAILS       -c wrangler.staging.toml   # tester emails, comma-separated
   npx wrangler secret put VAPID_PRIVATE_JWK  -c wrangler.staging.toml
   npx wrangler secret put RATE_SALT          -c wrangler.staging.toml
   npx wrangler deploy -c wrangler.staging.toml
   ```
5. **Pages project.** Workers & Pages → Create → Pages → Connect to Git (**authorizes the Cloudflare GitHub app on the repository — owner approval**). Repository `meggzzcode/bobsmobiledetail`.
   - **Production branch: `claude/bobs-detail-website-engineering-ag2ue4`** (so the `<project>.pages.dev` hostname serves the engineering branch, and every CMS commit to it rebuilds the site). `main` is never built as the site.
   - Preview deployments → custom branches: **none** or the same branch only, so no other branch ever publishes.
   - Build command `npm run build:staging` · output `.output/public` · `NODE_VERSION=22`.
   - Build variables: see `.env.staging.example`.
   - The `functions/` folder is read from the repository root. UNCONFIRMED in Cloudflare's docs for non-root output directories: after the first build confirm the deployment shows "Functions" in its details.
6. **Access.** Zero Trust → Access → Applications → Add → Self-hosted. Hostnames: `<project>.pages.dev` and `*.<project>.pages.dev` (Cloudflare's own Pages procedure creates these two; if manual creation on `pages.dev` is refused, follow the "Enable Access on your `*.pages.dev` domain" steps in developers.cloudflare.com/pages/platform/known-issues/). Policy **Allow**: emails = testers only. Add a second application/policy **Bypass** for `/manager/manifest.webmanifest` and `/manager/icons/*` only (the browser fetches them without cookies; needed for installation). Copy the application's **AUD tag**.
   Also turn on Pages → Settings → "Enable access policy" (previews), as a second layer.
7. **Pages runtime settings.** Variables: `STAGING_GATE=true`, `ACCESS_TEAM_DOMAIN`; secrets: `ACCESS_AUD`, `OWNER_EMAILS` (same values as the Worker). **Bindings → Service binding: variable `API` → Worker `bobs-inquiries-staging`** (dashboard; the `[[services]]` snippet for Pages is UNCONFIRMED in the docs, so use the dashboard). Redeploy.
8. **Open the gates for testing.** Set Worker `SUBMISSIONS_ENABLED="true"` (and later `PUSH_ENABLED="true"`) and redeploy the Worker, only after the owner says go.

## 5. Verification matrix (run before anyone else is invited)

Unauthenticated, from a machine that is not signed in, for each of: `https://<project>.pages.dev`, the per-deployment URL `https://<hash>.<project>.pages.dev`, the branch alias `https://<branch>.<project>.pages.dev`:

```bash
for p in / /manager/ /manager/inquiries/ /assets/ ; do curl -s -o /dev/null -w "$p %{http_code}\n" "$URL$p"; done
curl -s -o /dev/null -w "owner api %{http_code}\n" "$URL/api/owner/inquiries"
curl -s -o /dev/null -w "push cfg %{http_code}\n" "$URL/api/owner/push/config"
curl -s -o /dev/null -w "public post %{http_code}\n" -X POST -H 'content-type: application/json' -H "origin: $URL" -d '{}' "$URL/api/inquiries"
```

Expect a redirect to the Access login (302) or `403 Access required` — **never 200 or any content**. Only `/manager/manifest.webmanifest` and `/manager/icons/*` may answer without sign-in. Repeat signed in as a non-listed email (expect 403) and as a tester (expect 200). Record the results in the acceptance checklist.

## 6. Pages CMS

Verified against pagescms.org (current docs): `type: select`/`reference`/`boolean`/`image`/`object`+`list`/`date`, `hidden`, `readonly`; "each branch has its own `.pages.yml`" and "you work on one branch at a time"; hosted Pages CMS is free (Pro is a paid per-project tier we do not need). **UNCONFIRMED:** a deep-link URL pattern for owner/repo/branch (none documented), whether `reference` can target a list inside one JSON file, and whether `list: true` works on `image` fields. Consequences:

- `VITE_CMS_URL=https://app.pagescms.org`; "Edit my website" opens it; the owner picks the repository, then the engineering branch in the branch menu. If a deep link is later confirmed, set `VITE_CMS_URL` to it (no code change).
- The gallery "Related service" stays an owner-friendly plain field: Bob types the service **name** ("Interior Refresh"); no internal id; a renamed or removed service just leaves the photo unlinked. (A dropdown would need services split into one file each; not done — no custom CMS or restructure.)
- Connect: app.pagescms.org → sign in with GitHub → **[APPROVAL]** authorize the Pages CMS GitHub app on the repository → open the repository → choose the branch.
- **Not yet tested:** saving from the hosted editor, the GitHub commit, the automatic rebuild. Test (fictional edits only, revert afterward): change a service description and price; hide a service; change business hours; replace a gallery photo with a test image; confirm the commit on GitHub, the Pages build, and the change on the staging site. Photos added through the CMS do **not** become production-approved: `approvedUploads` is only changed by the owner's explicit decision.

## 7. Owner app (PWA) and push on staging

Manifest, scope `/manager/` and the service worker are origin-relative, so they work on `pages.dev` unchanged (verified locally; the build-served browser flow passes). Install and push subscriptions are **per origin**: when the final domain is activated, testers must reinstall the app and re-enable notifications there; the old `pages.dev` subscriptions simply expire and are cleaned up on the first 404/410. Push payloads are generic ("New inquiry"); the lock screen shows no customer data. Real pushes go only to subscriptions that an allow-listed tester created on their own authorized device; nothing is sent to Bob unless Bob is a listed tester who enabled it himself.

## 8. Acceptance checklist (staging)

1. Verification matrix (§5) clean on all three hostnames.
2. Unlisted email cannot open the site, manager or API.
3. Tester opens `/manager/`, signs in, sees an empty inbox (no sample data, staging banner shown).
4. Submit a fictional quote on the site → confirmation with reference → appears as New in the manager within one refresh. Retry the same submission → still one inquiry.
5. Submit a fictional partnership inquiry → appears.
6. Change status, add a private note, reload → persisted. Delete → gone.
7. Install the app (Chrome Android / Safari Add to Home Screen) → opens standalone at `/manager/`.
8. Enable notifications on an authorized test device; submit a fictional quote from another device → generic notification arrives; tapping opens the Inquiries list behind login.
9. Airplane mode → offline page, no customer data. Sign out → session ended; reopening requires login.
10. Pages CMS edit → GitHub commit → rebuild → change visible (§6).
11. Searching the staging URL in a search engine finds nothing; `robots.txt` Disallow and `noindex` present.
12. Data deletion: delete test inquiries in the manager; `wrangler d1 execute bobs-inquiries-staging --remote --command "select count(*) from inquiries"` shows 0.
13. Backup/restore drill: `wrangler d1 export`, then restore into a scratch database.

## 9. Free-tier costs and limits (from Cloudflare docs, fetched 2 Dec 2026)

Expected cost: **$0** (domain not needed). Limits that matter: Workers Free 100,000 requests/day, 10 ms CPU/request; because the gate runs in front of static files, **every page and asset request by a tester counts toward that 100,000/day** (resets 00:00 UTC) — ample for a handful of testers; each API call is two Worker invocations (Pages Function + Worker). D1 Free: 5 M rows read/day, 100 k rows written/day, 500 MB per database, Time Travel 7 days. Turnstile Free: 20 widgets. Zero Trust Free: card required at onboarding (not charged); **seat limit UNCONFIRMED** (the limits page lists none). Workers rate-limit binding on Free: UNCONFIRMED — staging relies on the built-in D1 throttle. Web Push to push services from Workers Free: UNCONFIRMED until tested. Email: Workers Free email sending is limited to _verified destination addresses_ (Cloudflare Email Service, beta); staging keeps `EMAIL_BACKUP_ENABLED="false"` and sends no email.

## 10. Remaining manual authorizations

(1) Accept or decline the card-on-file requirement for Zero Trust. (2) Authorize Cloudflare's GitHub app on the repository. (3) Authorize the Pages CMS GitHub app. (4) Provide the tester email list. (5) Create/approve each Cloudflare resource in §4. (6) Approve flipping `SUBMISSIONS_ENABLED` and `PUSH_ENABLED` on the staging Worker. (7) Name the authorized test devices. Nothing here authorizes production launch.

## 11. Moving from staging to the registered domain

1. Register the domain in the owner's name **[APPROVAL, purchase]**; add it to the owner's Cloudflare account.
2. Create **new** production resources: Worker (`worker/wrangler.toml`), D1, Turnstile widget, VAPID pair, Access application, secrets. Do not reuse staging data or keys.
3. Route the production Worker at `<domain>/api/*` (same origin) — no Pages Function forwarder needed (without an `API` binding `/api` returns 404 from Pages, and `STAGING_GATE` is not set so the gate is a pass-through).
4. Pages: add the custom domain; build with `VITE_DEMO_MODE=false` and no `VITE_APP_ENV`, `VITE_SITE_URL=https://<domain>`, production Turnstile site key, `VITE_CMS_URL`. Access applications for `<domain>/manager/*` and `<domain>/api/owner/*`.
5. Owner clears every launch-gate item in `docs/DEPLOYMENT.md` (prices, photo/logo permissions, privacy copy), then authorizes launch.
6. Testers and Bob reinstall the PWA and re-enable notifications on the new origin. Retire the staging project, Worker, D1 and secrets; remove tester access.
7. Remove agency access (Cloudflare members, GitHub collaborators, CMS authorization) after handover.
