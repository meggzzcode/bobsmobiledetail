# Domain-free staging — one Worker, $0, no Cloudflare Access

**Status:** implemented and tested locally; **nothing deployed or provisioned.** Deployment needs the owner's explicit go-ahead. Fictional data only. Production (Cloudflare Access, `worker/wrangler.toml`) is unchanged.

## Architecture

One Worker `bobs-detail-staging` at `https://bobs-detail-staging.<account-subdomain>.workers.dev` serves the site (Workers Static Assets, `run_worker_first = true`), the Business Manager and `/api/*` on one origin, against the existing D1 `bobs-detail-db-staging` (binding `DB`). The Worker authenticates **before** any file is served. No Pages project, Pages Function or service binding (`functions/` was removed). Config: `worker/wrangler.staging.toml` (validated with `wrangler deploy --dry-run`; syntax checked against current Cloudflare docs: `[assets] directory/binding/run_worker_first/not_found_handling="404-page"`, `workers_dev`, `preview_urls`).

| Env         | Select                                                | Data                     | Access                                  |
| ----------- | ----------------------------------------------------- | ------------------------ | --------------------------------------- |
| Demo        | default                                               | simulated                | open link                               |
| **Staging** | `VITE_APP_ENV=staging` (+ Worker `AUTH_MODE=session`) | real Worker + staging D1 | reviewer/owner keys                     |
| Production  | `VITE_DEMO_MODE=false`, no `VITE_APP_ENV`             | production resources     | Cloudflare Access (optional, unchanged) |

Staging can't become production: `VITE_APP_ENV` wins (`scripts/app-env.mjs`, tested); production content gates (`pricesConfirmed`, `approvedUploads`) are untouched; staging shows the private-preview content like the demo. Prices: staging shows the sample prices with no estimate wording via its own staging-only display flag (`VITE_STAGING_SHOW_PRICES`, default on, resolved in `scripts/app-env.mjs`); production shows a price only when the owner sets `pricesConfirmed`, so staging prices never reach production (see `docs/CONTENT-GUIDE.md`, "Price visibility").

## Authentication (staging only)

- **Two roles.** Reviewer: view site, submit fictional inquiries. Owner: also `/manager/*`, inbox, status, notes, push subscriptions. A reviewer key never grants owner access (tested).
- **Credentials:** each role has a random 256-bit access key from `node scripts/generate-staging-credentials.mjs` (run privately; keys go to a password manager, never chat/repo). The Worker stores only **HMAC-SHA256(SESSION_SECRET, key)** as secrets (`OWNER_KEY_HASH`, `REVIEWER_KEY_HASH`). Rationale: high-entropy random keys don't need a slow password KDF, so verification costs ~0 CPU on Workers Free (10 ms limit) and nothing is weakened; no custom cryptography (WebCrypto only); no registration; constant-time compare, both hashes always checked.
- **Sessions:** opaque random token in cookie `__Host-bobs_session` (`HttpOnly; Secure; SameSite=Strict; Path=/`, no Domain); only its SHA-256 is stored in D1 (`sessions`, migration `0002`). Expiry: reviewer 12 h, owner 8 h. Logout deletes the row. Rotating a key (re-put the secrets) revokes all sessions of that role. Revoke everything: `wrangler d1 execute bobs-detail-db-staging --remote -c worker/wrangler.staging.toml --command "delete from sessions"`.
- **Brute force:** 5 failures/15 min per client address (hashed) and 30 globally → 429 even for the right key.
- **CSRF:** SameSite=Strict + exact `Origin` check on login/logout + `X-Requested-With: manager` on owner writes. `Referrer-Policy: same-origin` (not `no-referrer`, which makes browsers send `Origin: null` — found by the browser test).
- **Boundary:** everything except `/staging/login` and `/manager/manifest.webmanifest` + `/manager/icons/*` (needed to install the app; no private content) requires a session: pages (302 to login), assets, `/uploads`, `/demo-assets`, `404.html`, API (401). `/manager/*` requires owner. **Observed responses (what to expect, not guesses):** an anonymous request to the owner API (`/api/owner/*`) returns **401** (never a redirect, never data); anonymous page requests get a 302 to `/staging/login`; a wrong `Origin` on a write returns **403**; a request whose `Host` is not the expected hostname is **refused**: the Worker code answers 404, and on the hosted deployment Cloudflare was observed to answer **403** before the Worker runs (an unrecognised Host header), so a tester should treat 403 and 404 as the same "refused" result. No `workers.dev` preview URLs (`preview_urls=false`). Responses: `Cache-Control: private, no-store`, `nosniff`, `X-Frame-Options: DENY`, `X-Robots-Tag: noindex`; login page has a strict CSP (`default-src 'none'`, one hash-pinned script that only restores a private `#token` fragment across the sign-in bounce, see `docs/COMMUNITY-LINKS.md`). A sign-in `next` value is a same-origin relative path (plus query) only: anything else becomes `/`. Owner paths are recognised case-insensitively and after percent-decoding, so `/%6Danager/` is 403 for a reviewer. The site itself carries a Content-Security-Policy from the generated `_headers` (see "Content-Security-Policy" in `docs/SECURITY-PRIVACY.md`).
- **Service worker** caches only hashed static code and the offline page (no HTML, no API); sign-out clears it and the session. Cached static code is not secret; it cannot reach data without a session.

## Local test results

Vitest 149/149 (incl. CMS-config, setup-script and 27 staging-auth tests: protected routes, login failure, throttling, role separation, owner CRUD/notes, CSRF, expiry, logout, rotation, forged cookies, headers, duplicates); typecheck clean; lint 0 errors. Browser flow `e2e/live-flow.cjs` with `E2E_STAGING=1` (static build behind the real staging Worker, in-memory D1, mocked Turnstile) passes: owner sign-in, submit with retry, inbox, status, notes, PWA manifest/SW/offline, anonymous refusal on 5 URLs, wrong key, reviewer refused at `/manager/` and owner API, sign-out. `wrangler deploy --dry-run` and local `d1 migrations apply` pass. **Not** verified live: Turnstile, real D1, push delivery, workers.dev behavior, Workers Builds.

## Free-plan findings (Cloudflare docs)

Workers Free: 100,000 requests/day (a `run_worker_first` Worker runs on every page/asset request; over-limit gets 429), 10 ms CPU, static asset requests "free and unlimited" when not invoking the Worker, 20,000 asset files/version. Workers Builds on Free: 3,000 build minutes/month, 1 concurrent build, 20-min timeout. D1 Free (docs): 5 M reads and 100 k writes/day, 500 MB/db. Turnstile Free. **No billing prompt is known for any step**, but this is unconfirmed until done. UNCONFIRMED: Workers rate-limit binding on Free (not used; D1 throttle is built in), push-service fetch on Free, exact D1 limits page (not fetched).

## Expected structure

`https://bobs-detail-staging.<account-subdomain>.workers.dev` · `/staging/login` · `/` and public pages · `/manager/` (owner) · `/api/inquiries`, `/api/owner/*`.

## Operator workflow (one command)

Needs: a local terminal (Node 22, clean checkout of branch `claude/bobs-detail-website-engineering-ag2ue4`), a browser to authorize `wrangler login` for account `32e97f9f…`, the Turnstile **secret** (dashboard → Turnstile → `bobs-detail-staging`), a password manager.

```bash
bun install --frozen-lockfile   # the repository has bun.lock only; `npm ci` cannot work
npm run setup:staging -- --prepare   # local only: no login, no remote call
npm run setup:staging                # prepare + remote (login, D1 check, migrations, deploy)
```

The script verifies repo/branch, Node and pinned Wrangler (`4.170.0`), Cloudflare account, config and `.pages.yml`, then runs tests, the build (`npm run build:staging`; build variables are fixed in `scripts/staging-config.mjs`, so none are needed in the dashboard) and `wrangler deploy --dry-run`. Remote steps need the typed phrase `deploy staging`. It refuses any other account, database, branch, hostname or config and never touches `worker/wrangler.toml` or production.

**Safe first deployment.** (1) Keys for owner/reviewer are generated locally into `~/.bobs-staging/` (mode 0600; only the path is printed) — save to the password manager, type `SAVED`. (2) Turnstile secret entered with hidden input. (3) Migrations `0001`, `0002` applied to `bobs-detail-db-staging` only: `npx wrangler d1 migrations apply bobs-detail-db-staging --remote -c worker/wrangler.staging.toml`. (4) One `wrangler deploy --secrets-file <tmp>` uploads Worker, assets and the 5 secrets (`SESSION_SECRET`, `OWNER_KEY_HASH`, `REVIEWER_KEY_HASH`, `RATE_SALT`, `TURNSTILE_SECRET`); `[secrets] required` fails the deploy if any is missing, so the site is never public. The temp file is outside the repo, 0600, removed in `finally`. (5) Anonymous checks on the live URL must all be refused. `SUBMISSIONS_ENABLED`, `PUSH_ENABLED`, `EMAIL_BACKUP_ENABLED` stay `"false"`; VAPID is not configured.

## Turnstile

New widget "Bob staging", hostname `bobs-detail-staging.<sub>.workers.dev` only. Site key → build variable; secret → Worker secret (entered in the dashboard/CLI, never in chat or files).

## Automatic deployment (Workers Builds — connected by Cowork)

**Status: connected.** Cowork connected Workers Builds after the protected first deploy; it deploys commits pushed to the engineering branch (`claude/bobs-detail-website-engineering-ag2ue4`) to the staging Worker automatically, with no manual step. Consequences:

- **Every push to that branch changes staging.** Treat a push as a deployment. Do not push work-in-progress, and never push a Worker that needs a newer database schema before the migration is applied (see `docs/MIGRATION-HANDOFF.md`: schema first, code second; the Worker's schema guard turns a mistake into a temporary 503, not data loss).
- A CMS commit (Pages CMS saves to the same branch) also rebuilds and redeploys staging. That is how content edits become visible.
- Pushing to `main` or any other branch does not deploy this Worker (non-production branch builds are off).
- Runtime secrets and variables set in the dashboard persist across builds; `[secrets].required` makes a deploy fail rather than ship without them. Free plan: 3,000 build minutes per month, so avoid pointless pushes.
- To roll back: roll forward through Git (`git revert` and push) so the older code is rebuilt with the current `[vars]` (submissions and push stay disabled). The dashboard Deployments rollback is not the default (an earlier version may carry `SUBMISSIONS_ENABLED="true"`): `docs/HOSTED-ACCEPTANCE.md` section 11.

Original connection settings (for reference or to reconnect). Settings: repo `meggzzcode/bobsmobiledetail`; production branch `claude/bobs-detail-website-engineering-ag2ue4`; root `/`; build `bun install --frozen-lockfile && npm run build:staging`; deploy `npm run deploy:gated` (schema gate, then `npx wrangler@4.170.0 deploy -c worker/wrangler.staging.toml`); build variable `NODE_VERSION=22` and the build SECRET `GATE_D1_TOKEN` (the original connection used `npm ci`, which cannot work without a `package-lock.json`; the authoritative settings are `docs/HOSTED-ACCEPTANCE.md` 3.3); **non-production branch builds off**. Runtime secrets persist (deploys are additive; `[secrets].required` fails a deploy lacking them). `main` cannot deploy to this Worker (branch selected; no other config). UNCONFIRMED: whether connecting triggers an immediate build, and whether the dashboard accepts a non-`main` production branch. An unexpected build is still an authenticated staging deploy. Free plan: 3,000 build min/month.

## Pages CMS corrections

Editor URL configured through `VITE_CMS_URL` (Edit my website opens it). Business details and photos are now separate files (`business.json` / `photos.json`) so the two editors cannot overwrite each other (enforced by a test and the build check). One **Phone number** field (any common US format) → display `(770) 546-4494` and call/text number derived; invalid numbers fail the build check. Service **Permanent ID** uses the documented Pages CMS `uuid` field (read-only, generation hidden); existing IDs are kept and never regenerated by the site (tested: renaming, similar names, hiding, old links). **Unverified in the hosted CMS:** automatic UUID creation for _new list items_, `uuid` accepting the three existing slug IDs, thumbnail spinners (docs: image `output` must be the public path; values under `/demo-assets` and `/uploads/work` may not match the `/uploads` media library — hypothesis only). If a new service saves without an ID the site still derives a stable-at-build one and the build warns.

## Live staging acceptance checklist

1. Anonymous: `/`, `/manager/`, `/assets/…`, `/uploads/…`, `/api/owner/inquiries`, `POST /api/inquiries` → 302/401, never content (also with another Host/preview URL: refused with 403 or 404). 2. Reviewer key: site loads, fictional quote stored with reference; `/manager/` → 403. 3. Owner key: manager shows the inquiry; change status, add note, reload, persisted. 4. Retry same submission → one inquiry. 5. Wrong key ×6 → 429. 6. Sign out → old cookie dead. 7. Install the app (`/manager/`); offline page; no data offline. 8. (Authorized device only) enable notifications; submit → generic notification; tap opens Inquiries behind sign-in. 9. Pages CMS edit → commit → rebuild → change visible. 10. `delete` test data; `wrangler d1 export` backup test. 11. Rotate keys → old sessions end.

## Remaining account-side steps

Run `npm run setup:staging` when keys or secrets need to be (re)created (Workers Builds is already connected); then (owner authorization only) flip the two gates. **Concerns:** staging has a static shared key per role (no individual accounts, no MFA) — adequate for a handful of fictional-data testers, not for production; every tester request counts toward 100k/day.

## Rotating the staging access keys (browser-only procedure)

Rotation ends every existing session and invalidates the old keys. How it works: a session row stores `key_tag`, the first 12 characters of the role's key hash (`OWNER_KEY_HASH` / `REVIEWER_KEY_HASH`); `getSession` re-checks it on every request, so changing a hash revokes that role's sessions immediately, and changing `SESSION_SECRET` changes both hashes (the hashes are HMACs under it). Tested in `worker/test/staging-auth.test.ts` (one role) and `worker/test/hardening.test.ts` (full rotation: old cookies dead, old keys refused, new key works).

Staging keys are separate from production authentication by construction: staging uses `AUTH_MODE="session"` with these three secrets; production uses Cloudflare Access and does not read them (a staging cookie is useless against a production Worker, tested), and `worker/wrangler.toml` does not mention them. Never reuse a staging key anywhere else.

Generate new keys **privately on a trusted computer** (the same secure process the setup script uses; nothing is printed to a shared screen or sent anywhere):

1. Run `npm run setup:staging`. When it says the access keys already exist it asks **"Rotate them (signs everyone out)? [y/N]"**: answer `y`. It generates a new `SESSION_SECRET`, `OWNER_KEY_HASH`, `REVIEWER_KEY_HASH`, `RATE_SALT` and the two new keys with WebCrypto, saves the two raw keys to `~/.bobs-staging/staging-access-keys-<date>.txt` (mode 0600, outside the repository; only the path is printed), and uploads the hashes with the next protected deploy (`--secrets-file`, removed afterwards).
2. Copy BOTH new keys into the password manager, then delete that file.
3. Give each tester only their role's new key. Old keys now return "That key is not valid".
4. Optional clean-up of dead sessions (they already cannot be used): D1 console on `bobs-detail-db-staging`: `DELETE FROM sessions;`

If you cannot run the script, rotate by hand: generate two random 32-byte values as the new keys and a new random `SESSION_SECRET` with a trusted tool, compute `HMAC-SHA256(SESSION_SECRET, key)` in hex for each key (`node scripts/generate-staging-credentials.mjs` does exactly this and prints to the terminal only), then in the Cloudflare dashboard > Workers & Pages > `bobs-detail-staging` > Settings > Variables and Secrets, replace the secrets `SESSION_SECRET`, `OWNER_KEY_HASH`, `REVIEWER_KEY_HASH` (and `RATE_SALT`) and deploy. Never paste a key or secret into chat, a ticket or the repository.

## Moving to the registered domain

Register the domain (purchase, authorization needed) → new production Worker/D1/Turnstile/VAPID/secrets from `worker/wrangler.toml` with Cloudflare Access (or equivalent) → `VITE_DEMO_MODE=false`, no `VITE_APP_ENV` → owner clears the launch gates in `DEPLOYMENT.md` → authorize launch. PWA installs and push subscriptions are per-origin: reinstall and re-enable on the new hostname. Retire staging Worker/D1/keys.

## Deploying by hand safely

Use `npm run deploy:staging` (strict schema gate, then the build with the gate again, then the pinned `wrangler deploy`). **A bare `wrangler deploy`, `wrangler versions deploy`, the dashboard Deploy/Rollback buttons, or a build/deploy command without the gate are NOT supported: they bypass the schema gate.** The gate fails closed (missing credentials, unknown target, unreachable database, unreadable or older schema all fail; the only opt-out is a local `GATE_ALLOW_UNVERIFIED=true`, refused in CI). Rehearse it against the real database read-only with `node scripts/check-schema-gate.mjs --require 99` (expect exit 1) and `--require 1` (expect exit 0). Full procedure: `docs/HOSTED-ACCEPTANCE.md`.
