# Deployment

> Staging on a free `*.pages.dev` hostname (no domain) is documented in **STAGING.md**. This file covers the final domain-based production setup.

Three client-owned Cloudflare pieces: **Pages** (static site), **Worker + D1** (inquiries), **Access** (owner login). Nothing here has been deployed or verified against live Cloudflare by the engineering work; everything below the "Verified locally" line is a procedure, not a result. Do not go live without the owner's written authorization.

## Verified locally

- `npm run build:static` produces `.output/public` (not `dist/client`) and runs `scripts/finalize-static.mjs`, which checks pages, titles, one H1, canonicals, noindex rules, and that no sample data/unapproved photos/unconfirmed prices ship in a production build.
- The static build plus the real Worker handler (in-memory SQLite, mocked Turnstile) pass `e2e/live-flow.cjs`.

## 1. Static site (Cloudflare Pages)

Build command `npm run build:static` · output directory `.output/public` · `NODE_VERSION=22`.

| Variable                  | Demo (default) | Production                                        |
| ------------------------- | -------------- | ------------------------------------------------- |
| `VITE_APP_ENV`            | unset          | unset (never `staging`)                           |
| `VITE_DEMO_MODE`          | unset          | `false` (only after authorization)                |
| `VITE_SITE_URL`           | –              | `https://<domain>` (absolute canonicals, sitemap) |
| `VITE_TURNSTILE_SITE_KEY` | –              | public Turnstile site key                         |
| `VITE_API_BASE`           | –              | empty for same-origin `/api`                      |
| `VITE_CMS_URL`            | –              | Pages CMS URL for "Edit my website"               |

Demo builds write `robots.txt` Disallow-all and noindex; production builds write a sitemap. `_headers` (security headers incl. the CSP, `/manager/*` no-store + noindex, `/community/*` noindex + no-referrer) and `_redirects` are generated; their effect on Pages is UNVERIFIED (`docs/HOSTED-ACCEPTANCE.md` sections 7.5 and 16).

`_redirects` contains exactly three rewrite rules for the resident community links (trailing-slash shapes, no splat): a missing file under `/community/` is a real 404, never the HTML shell. `/api/*` is routed to the Worker (JSON only) and never rewritten.

## 2. Worker and D1 (`worker/`)

```bash
cd worker
npx wrangler d1 create bobs-inquiries        # put the id in wrangler.toml
npx wrangler d1 migrations apply bobs-inquiries --remote
npx wrangler secret put TURNSTILE_SECRET
npx wrangler secret put ACCESS_AUD
npx wrangler secret put OWNER_EMAILS          # comma-separated owner emails
npx wrangler secret put RATE_SALT
npx wrangler secret put VAPID_PRIVATE_JWK     # only if push is enabled
cd ..
npm run deploy:production                      # schema gate (worker/wrangler.toml) then the pinned wrangler deploy
```

Deploy the Worker ONLY with `npm run deploy:production`: it runs the pre-deployment schema gate first (`scripts/check-schema-gate.mjs --config production`, fail-closed: it refuses while a `REPLACE_*` value remains, without a D1-read token in `GATE_D1_TOKEN`, or while the production database is older than `REQUIRED_SCHEMA`). A bare `wrangler deploy` bypasses the gate and is not a supported route. Install with `bun install --frozen-lockfile` (the repository has `bun.lock` only).

Replace every `REPLACE_*` in `wrangler.toml`. Route the Worker at `<domain>/api/*` so the site, API and Access share one origin. `SUBMISSIONS_ENABLED` and `PUSH_ENABLED` ship `"false"`; the public endpoint returns 503 until set to `"true"`.

## 3. Cloudflare Access

Create a self-hosted Access application covering `<domain>/manager/*` and `<domain>/api/owner/*`, allow only the owner's email(s). Add **Bypass** policies for `/manager/manifest.webmanifest`, `/manager/icons/*`, `/manager/sw.js` and `/manager/offline.html` so the app can install. Do **not** put Access on `/api/inquiries` (public, protected by Turnstile + rate limits). The Worker independently verifies the Access JWT and the `OWNER_EMAILS` allowlist and fails closed. Free-plan user limits and the card-at-onboarding requirement are UNCONFIRMED; check Cloudflare's current pricing page.

## Launch gate (all required, none done)

Owner confirms prices (`pricesConfirmed`), photo permissions (`approvedUploads`), logo permission, final privacy/legal copy; Access, Turnstile and VAPID configured; test inquiry sent end to end by the owner; then `VITE_DEMO_MODE=false` and `SUBMISSIONS_ENABLED="true"`.

## Database migrations and releases

Apply D1 migrations (`worker/migrations/0001`-`0007`) BEFORE deploying a Worker that needs them, using the browser-only process in `docs/MIGRATION-HANDOFF.md`; the Worker refuses database requests with a 503 until `schema_meta.version` matches. Client handover steps are in `docs/HANDOVER.md`; notification setup (`VAPID_PRIVATE_JWK`, not `VAPID_PRIVATE_KEY`) in `docs/NOTIFICATIONS.md`. After a production build run `npm run check:public-output`.
