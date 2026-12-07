# Security and privacy summary

Implemented and unit/e2e tested locally (mocked Cloudflare): strict shared validation; Turnstile verification (fail-closed); per-IP rate limit (hashed IP); idempotency key; success shown only after storage; owner API requires a valid Access JWT (RS256 vs team JWKS, iss/aud/exp/nbf) plus email allowlist, fail-closed; cross-site writes rejected; parameterised SQL; no PII in logs; customer data in memory only in the browser; service worker never caches `/api` or HTML; `/manager/*` noindex + no-store.

Not verified: real Access/Turnstile/D1, `_headers` on Pages, push on devices, any penetration test. The `/privacy` page describes the implemented behavior but is **not legal advice**; the owner must review it before launch. Data is stored in the owner's Cloudflare account; Cloudflare is a processor of it.
Device loss: remove the device's push subscription by signing out in the app, revoke the Access session in the Cloudflare Zero Trust dashboard, and change the allowlist if the account is at risk.

## Customer history, export and deletion (implemented locally, not deployed)

- Search, "possible returning customer", completion details, CSV export and deletion are owner-only Worker endpoints under `/api/owner/*` (same Access / staging-owner authentication; reviewers and signed-out callers get 401). Nothing is exposed to the public site.
- Returning-customer matching uses normalized phone or email (and organization for partnerships), never a name alone, and is shown as "may be the same customer", not proof. Private notes of earlier inquiries are shown to the owner only.
- SQL is parameterized; search text has LIKE wildcards escaped and is length-capped. Search text stays in browser memory (not URL, storage or analytics).
- Deletion is permanent, needs a confirm step, Origin check and `X-Requested-With`; an audit row (reference, kind/status, time; no personal data) is kept. Export returns `Cache-Control: no-store`, `Content-Disposition: attachment`, refuses `Sec-Fetch-Site: cross-site`, neutralizes spreadsheet formulas (cells starting `= + - @`, tab, CR or LF get a leading `'`), omits internal ids/tokens, and is audited. The downloaded file contains customer data: the owner must store it privately.
- Retention: default is unchanged (finished inquiries deleted after `RETENTION_DAYS`). `RETENTION_MODE=indefinite` keeps inquiries until manually deleted and requires the owner's written approval; the privacy page wording must match the chosen policy. Sessions and rate-limit rows are always purged.
- Not verified: real D1/Access, the migration against real D1, any penetration test.

## Outbound leads and partnerships (implemented locally, not deployed)

- Owner-added records use `POST /api/owner/inquiries`: owner authentication plus Origin and `X-Requested-With: manager` checks. There is no Turnstile (the caller is the signed-in owner) and the public `/api/inquiries` endpoint is unchanged and cannot create owner-origin records. Validation is shared with the site but relaxed (a name or an organization is enough). Reviewers and signed-out callers get 401.
- Audit rows for creating a record or changing a quote-link code hold the opaque reference and a non-personal note only; no names, phones, emails or notes.
- The quote link carries an opaque random code (`?ref=`), not a partnership name or id. The Worker resolves it server-side; unknown or revoked codes are ignored silently and nothing about the partnership is echoed to the visitor. The page reads `ref` once into component state, never writes it to browser storage, and there is no analytics. Anyone holding a link can attribute a request to that partnership, so revoke or regenerate a link if it is shared widely by mistake.
- Customer details typed into the Add form stay in component state only. Demo mode keeps everything in memory with fictional data.
- Partnership follow-ups are reminders on the owner's screen only: nothing is sent automatically.
- Not verified: real D1, Access, the migration against real D1, any penetration test.

## Hardening release (implemented locally, not deployed)

- **Error classes, no leakage.** Public submission failures return stable codes (`invalid_input`, `verification_failed`, `rate_limited`, `submissions_disabled`, `temporarily_unavailable`, `conflict`; table in `docs/DATABASE.md`) with generic messages. Rate limiting runs before validation and the spam check; the spam check fails closed and never says why. Operational logs contain the code only (tested: no email, phone or database error text).
- **Health report** (`GET /api/owner/health`, owner only) reports presence/state, never a secret value, length or fragment, and states that "configured" does not prove a secret is valid. The last Turnstile outcome is recorded by class and time only.
- **Schema guard:** a Worker ahead of its database answers 503 and writes nothing (`docs/MIGRATION-HANDOFF.md`).
- **Owner-editable retention** (`PUT /api/owner/settings`, owner only, Origin + `X-Requested-With`, audited without personal data). With no saved setting the environment policy applies unchanged. "Indefinite" still requires the owner's written approval and a matching privacy page.
- **Private growth pack** is served only to the signed-in owner by the Worker and is checked out of the public build by `npm run check:public-output` (`docs/PRIVATE-REPO-READINESS.md`).
- Staging key rotation revokes sessions (tested); staging credentials are separate from production Access (`docs/STAGING.md`).

## Content-Security-Policy

The generated `_headers` (scripts/finalize-static.mjs, built by `scripts/lib/csp.mjs`) sends one CSP for every page: `default-src 'self'`; `script-src 'self' 'unsafe-inline' https://challenges.cloudflare.com` (inline hydration scripts change every build, so no hash list is possible on a static host); `frame-src https://challenges.cloudflare.com`; `connect-src 'self' <Worker API origin from VITE_API_BASE> https://challenges.cloudflare.com` (Turnstile needs the script, the challenge iframe and its connections); `img-src 'self' data: blob:`; `style-src 'self' 'unsafe-inline'`; `font-src 'self' data:`; `worker-src`/`manifest-src 'self'` (Manager app); `frame-ancestors 'none'`; `object-src 'none'`; `base-uri`/`form-action 'self'`. The header string is covered by `worker/test/csp-and-gate.test.ts`.

**Effective in the real architecture:** the staging Worker adds this CSP itself to every HTML response (including the 404 page), replacing any upstream value (`worker/test/final-backend.test.ts`); the staging sign-in page has its own policy (`default-src 'none'` plus one hash-pinned script); on production Pages the generated `_headers` is the only source and API responses (JSON) carry none. Exact hosted/Safari checks: `docs/HOSTED-ACCEPTANCE.md` section 7.5.

**Not verified on the hosted site:** that Cloudflare Pages / Workers Static Assets apply `_headers` exactly as written, and that no page logs a CSP violation in a real browser (open the console on `/`, `/request-quote/`, `/manager/` after sign-in and submit a quote with the real Turnstile widget). If a legitimate resource is blocked, add its exact origin in `scripts/lib/csp.mjs` and rebuild; do not remove the policy.

## Final backend audit additions (local; see `docs/AUDIT-BACKEND.md`)

- **Rate limiting fails closed on a hosted Worker:** with neither the rate-limit binding nor `RATE_SALT`, `ENVIRONMENT = production | staging` refuses public submissions (429) instead of running unthrottled. Confirm `RATE_SALT` exists before launch.
- **Unsupported owner list filters are 400** (`invalid_filter`), never "everything".
- **Idempotency keys** reused for different content are refused, never silently replayed.
- **Response headers by layer** (staging single Worker vs production Pages + JSON-only Worker) and the `curl -I` acceptance checklist: `docs/HOSTED-ACCEPTANCE.md` section 7.
- Owner/reviewer isolation is tested for every `/api/owner/*` route (anonymous and reviewer: 401, no data, nothing written).
