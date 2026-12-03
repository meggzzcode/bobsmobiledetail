# Owner / client handover (browser-only)

**Documentation only.** Nothing in this file has been executed, and no agent should execute it: every step is done by the client (or by a helper sitting with them) in their own browser, signed in as themselves. The goal: after handover the client owns and can run everything independently (GitHub, Cloudflare account, Worker, D1 database, secrets, domain, content editing, notifications), and the agency keeps no standing access.

Related: `docs/OWNERSHIP.md` (what the client owns), `docs/DEPLOYMENT.md` (production setup), `docs/NOTIFICATIONS.md` (push), `docs/MIGRATION-HANDOFF.md` (database changes), `docs/PRIVATE-REPO-READINESS.md` (repository visibility), `docs/STAGING.md`, `docs/SECURITY-PRIVACY.md`.

Rules for the whole handover: never paste a secret into chat, email, a ticket or the repository; type or paste secrets only into the Cloudflare dashboard or a password manager; every account has two-factor authentication and the client's own recovery codes stored offline; where this file says UNCONFIRMED, check the provider's current page first.

## 0. Before you start

- [ ] The client has a password manager and a phone with an authenticator app.
- [ ] The client decides the legal business name for each account and uses a business email they control (not the agency's).
- [ ] Launch gates are still as the client wants them (`SUBMISSIONS_ENABLED="false"` until the written go-ahead; prices confirmed; photo permissions; privacy page reviewed). Handover does not open them.

## 1. Client-owned GitHub

1. The client creates (or already has) a GitHub account with two-factor authentication; optionally a GitHub organization for the business.
2. Transfer the repository to the client: current owner > repository > Settings > General > Danger zone > **Transfer** > the client's account/organization. The client accepts the transfer (email link).
3. On the client's side: Settings > Collaborators: add only people who need access (the agency only if the client wants it; remove them at the end). Decide visibility with `docs/PRIVATE-REPO-READINESS.md` (the growth pack should not be in a public repository).
4. Re-install the apps on the **new owner** (installations do not move with a transfer): **Cloudflare Workers and Pages** GitHub app and **Pages CMS** (GitHub > Settings > Applications > configure > repository access). The Lovable connection mentioned in `AGENTS.md` must be re-linked by the client or retired.

## 2. Client-owned Cloudflare account, Worker and D1

1. The client creates a Cloudflare account with the business email and two-factor authentication. Billing: the design target is free tiers only; accept no paid upgrade without reading it first (see `docs/COSTS.md`; Access and Email Service requirements are UNCONFIRMED).
2. **D1 database:** Storage & databases > D1 > Create database (name it for the business, e.g. `<business>-inquiries`). Note its ID.
3. **Apply the schema** with the console, in order: open the database > Console and paste the migration files exactly as listed in `docs/MIGRATION-HANDOFF.md` (0001 and 0002 first, then 0003, 0004, 0005; verification queries after each). A new client database starts at 0001. The schema-version check must read `5` before the Worker is deployed.
4. **Worker:** Workers & Pages > Create > import the client's repository (the Git connection from step 1.4); config `worker/wrangler.toml`; set the `REPLACE_*` values in a reviewed commit (domain, team domain, D1 id, subject). Keep `SUBMISSIONS_ENABLED="false"` and `PUSH_ENABLED="false"`.
5. **Fresh production secrets (never reuse staging values).** Worker > Settings > Variables and Secrets > add as type **Secret**: `TURNSTILE_SECRET` (from step 6), `ACCESS_AUD` and `OWNER_EMAILS` (step 4 of section 3), `RATE_SALT` (a new random 32-byte value generated with a trusted tool), and later `VAPID_PRIVATE_JWK` (section 5). Do not add `SESSION_SECRET`, `OWNER_KEY_HASH` or `REVIEWER_KEY_HASH`: those belong to staging only.
6. **Turnstile:** Turnstile > add a widget for the client's real domain only; the **site key** goes into the build variable `VITE_TURNSTILE_SITE_KEY`, the **secret** into the Worker secret above.

## 3. Production owner sign-in (Cloudflare Access)

1. Zero Trust > Access > Applications > Add a self-hosted application covering `<domain>/manager/*` and `<domain>/api/owner/*`; policy: allow only the owner's email address(es). Add Bypass policies for `/manager/manifest.webmanifest`, `/manager/icons/*`, `/manager/sw.js`, `/manager/offline.html` so the app installs. Do not protect `/api/inquiries`.
2. Zero Trust may require a payment method to enable (UNCONFIRMED): the client decides; if declined, the owner sign-in is not available and the Manager must stay closed.
3. Copy the application's **Audience (AUD) tag** and the **team domain**; set `ACCESS_TEAM_DOMAIN` (variable) and `ACCESS_AUD` (secret), and `OWNER_EMAILS` (secret, comma-separated). The Worker re-verifies the Access token and the allowlist on every owner request and fails closed.
4. Test: open `<domain>/manager/` in a private window: you are sent to the Access login; after login the Manager loads; open `/api/owner/health`: `authMode` is `access`, `schema.ok` is `true`.

## 4. Client domain and website publishing

1. Register or transfer the domain in the **client's** name at a registrar they control (two-factor authentication on); add it to the client's Cloudflare account (DNS).
2. Site hosting: Pages (static site, build `npm run build:static`, output `.output/public`, variables in `docs/DEPLOYMENT.md`) and route the Worker at `<domain>/api/*` so site, API and Access share one origin. Set `ALLOWED_ORIGIN` and `VITE_SITE_URL` to `https://<domain>`.
3. Production build variables: `VITE_DEMO_MODE=false` ONLY after the written go-ahead; never set `VITE_APP_ENV`.
4. Run `npm run build:static && npm run check:public-output` on the release before it is published: it fails if the growth pack or any secret-like material is in the public output.
5. **Independent publishing:** with the Git connection in the client's account, a commit to the production branch builds and publishes without the agency. The client can roll back from Deployments.

## 5. CMS access and notification enrollment

1. **Pages CMS:** the client (and any editor) signs in with GitHub and opens the repository (section 1 and `docs/PRIVATE-REPO-READINESS.md` for private repositories). Test: edit one word, save, wait for the build, see it live.
2. **Notifications:** follow `docs/NOTIFICATIONS.md` exactly (generate a fresh key pair on the client's trusted computer; `VAPID_PUBLIC_KEY`, `VAPID_SUBJECT` variables; `VAPID_PRIVATE_JWK` secret; `PUSH_ENABLED=true` only when the client approves; enroll the phone from the installed app; send a test quote). Email backup stays off unless the client wants it.
3. Install the Business Manager on the owner's phone (Share > Add to Home Screen on iPhone) and complete the device acceptance test in `docs/PWA-DEVICES.md`.

## 6. Launch (only with the client's written authorization)

Checklist in `docs/DEPLOYMENT.md` ("Launch gate"). Then, and only then: `SUBMISSIONS_ENABLED="true"` in the Worker variables and the production build with `VITE_DEMO_MODE=false`. Check `GET /api/owner/health` (database ok, schema ok, Turnstile configured), submit one real test request end to end, confirm the notification and the stored inquiry, delete the test record.

## 7. Final clean-up list (after the client confirms everything works independently)

- [ ] **Temporary secret files:** delete any key or secret file on the agency's and helpers' computers (for example `~/.bobs-staging/staging-access-keys-*.txt`, temporary `--secrets-file` files, exported `.env`/`.dev.vars`, terminal history that printed keys). Empty trash.
- [ ] **Key rotation:** rotate everything a third party ever saw or could have seen: Worker secrets (`TURNSTILE_SECRET`, `RATE_SALT`, VAPID pair), staging access keys (procedure in `docs/STAGING.md`), any password-manager entries shared during setup. The client re-enters the new values in their own dashboard.
- [ ] **Revoke Wrangler / API access:** the agency signs out of Wrangler (`wrangler logout`) and the client revokes it: Cloudflare dashboard > My Profile > API Tokens (delete tokens the agency created) and > Authentication/Connected apps (revoke the **Wrangler OAuth** session). Revoke any GitHub personal access tokens and OAuth apps the agency used (GitHub > Settings > Applications / Developer settings).
- [ ] **Delete the Codespace** (and any other cloud dev environment, sandbox or scratch repository holding a copy of the code or keys): GitHub > Codespaces > delete.
- [ ] **Remove agency access:** Cloudflare Members (account and Zero Trust), GitHub collaborators, Pages CMS editors, registrar, Lovable workspace sharing.
- [ ] **KEEP the deploy credentials the client needs:** the Git connection to Cloudflare Workers Builds/Pages (so commits still deploy), the Worker secrets, and the client's own Cloudflare login. Removing these breaks publishing.
- [ ] **Retire staging** (Worker `bobs-detail-staging`, D1 `bobs-detail-db-staging`, its Turnstile widget, the three staging secrets) once the client no longer needs a test site, or keep it under the client's account with its own rotated keys.
- [ ] **Backups and records:** the client exports the D1 database once (`wrangler d1 export` or the dashboard export where offered; store privately, it holds customer data), keeps the `docs/` folder, and stores recovery codes offline.
- [ ] Sign-off: the client confirms in writing that they can (a) edit content and publish, (b) sign in to the Manager and receive a notification, (c) read the health report, (d) roll back a deployment, (e) run a migration from `docs/MIGRATION-HANDOFF.md`.

## 8. What is not verified

Everything here is a procedure; none of it was run against real Cloudflare, GitHub or Pages CMS accounts by the engineering work. Cloudflare and GitHub rename menus often: follow the intent (create/own/secret/route/allowlist) and check the provider's current documentation for exact labels.
