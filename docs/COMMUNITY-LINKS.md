# Resident community links (static hosting)

The site is static, so dynamic ids cannot be prerendered. Two patterns cover every dynamic URL.

## Public resident links: ONE shell, host rewrite

| Link                     | Shape                                                         | Built by        |
| ------------------------ | ------------------------------------------------------------- | --------------- |
| Permanent community link | `/community/{communityId}/`                                   | `communityPath` |
| Event link (one visit)   | `/community/{communityId}/visit/{visitPublicId}/`             | `visitPath`     |
| Private status link      | `/community/status/#{token}` (token in the **fragment only**) | `statusPath`    |
| Partner quote link       | `/request-quote/?ref=CODE` (10 characters, `PARTNER_CODE_RE`) | `quotePath`     |

All four builders **and** the parser the shell uses (`parseCommunityPath`) live in
`src/shared/community-paths.ts`. The Growth promo code (`features/toolkit/promo/links.ts`: links, QR codes,
flyers, share text) re-exports them, so what is printed can never drift from what the shell understands.
Trailing slashes are optional when parsing.

`/community/` is the only prerendered community page. Every other extension-less `/community/*` path is answered
with that page at the **original URL** (status 200) and the client router reads `location.pathname`:

- **Pages**: `_redirects` line `/community/* /community/index.html 200` (written by `scripts/finalize-static.mjs`,
  rule text in `scripts/lib/redirects.mjs`). Real files win over the rule.
- **Staging Worker**: `worker/src/staging-entry.ts` (`isCommunityShellPath`), **after** the staging session gate.

Kept on purpose: `/api/*` is never rewritten; `/manager/*` keeps its owner gate; the shell is
`noindex, nofollow` with `referrer: no-referrer`; no token ever appears in a path or query; the status page
reads the fragment once, then removes it from the address bar (so refreshing a status page needs the original link).

Known limits:

- **Pages cannot exclude file extensions** in `_redirects`: a missing `/community/typo.png` answers with the shell
  (200) on Pages. The staging Worker answers a real 404. Real assets never live under `/community/`.
- **Staging sign-in drops the fragment**: opening a status link while signed out goes through `/staging/login`,
  which returns to the path without the `#token`. Testers sign in first, then open the link. (Production has no
  sign-in in front of public pages.)

Tests: `src/test/community-links.test.ts` (round trips, Pages emulation over a synthetic site and, when
`.output/public` exists, the real build), `worker/test/community-links.test.ts` (staging Worker with a fake
`ASSETS`), `e2e/community-links.cjs` (real browser, direct open + refresh, both hosts).

## Owner detail pages: ONE static page each, id in the query

Same pattern as the live inquiry page `/manager/inquiry/?id=`:

| Page                  | URL                                         |
| --------------------- | ------------------------------------------- |
| Partnership workspace | `/manager/partner/?id={inquiryId}`          |
| Community visit       | `/manager/visit/?id={visitId}`              |
| Arrange a visit       | `/manager/visit-new/?partnerId={inquiryId}` |

Builders and the id validator: `src/features/manager/links.ts` (`partnerLink`, `visitLink`, `newVisitLink`,
`opaqueIdParam`; ids are `^[A-Za-z0-9_-]{1,64}$`). They are prerendered in demo **and** live builds (`vite.config.ts`
`pages`; `finalize-static.mjs` requires them), are noindex and `no-store` like every `/manager/*` page, and an
incomplete or malformed id shows a plain explanation without calling the API. The old path-parameter URLs
(`/manager/partners/$id`, `/manager/visits/...`) no longer exist. The owner service worker is unchanged (network-only
navigations, assets + offline page only). Test: `e2e/manager-detail-pages.cjs`, `src/test/manager-detail-links.test.tsx`.
