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
