# Security and privacy summary

Implemented and unit/e2e tested locally (mocked Cloudflare): strict shared validation; Turnstile verification (fail-closed); per-IP rate limit (hashed IP); idempotency key; success shown only after storage; owner API requires a valid Access JWT (RS256 vs team JWKS, iss/aud/exp/nbf) plus email allowlist, fail-closed; cross-site writes rejected; parameterised SQL; no PII in logs; customer data in memory only in the browser; service worker never caches `/api` or HTML; `/manager/*` noindex + no-store.

Not verified: real Access/Turnstile/D1, `_headers` on Pages, push on devices, any penetration test. The `/privacy` page describes the implemented behavior but is **not legal advice**; the owner must review it before launch. Data is stored in the owner's Cloudflare account; Cloudflare is a processor of it.
Device loss: remove the device's push subscription by signing out in the app, revoke the Access session in the Cloudflare Zero Trust dashboard, and change the allowlist if the account is at risk.
