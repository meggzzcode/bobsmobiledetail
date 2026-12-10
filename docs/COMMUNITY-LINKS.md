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

`/community/` is the only prerendered community page. The known resident link shapes are answered with that page at
the **original URL** (status 200) and the client router reads `location.pathname`:

- **Pages**: three `_redirects` rewrite rules (written by `scripts/finalize-static.mjs`, text in
  `scripts/lib/redirects.mjs`): `/community/status`, `/community/:cid/`, `/community/:cid/visit/:vid/`. They are SHAPES
  with a trailing slash and no splat, because a `_redirects` rule cannot exclude file extensions and Cloudflare applies
  redirects "regardless of whether or not an asset matches": a `/community/*` rule answered a missing
  `/community/typo.png` with the HTML shell and 200. Now a missing file matches no rule and gets the real 404 page; a test
  proves that no rule matches any real file of the build. A hand-trimmed `/community/<id>` (no slash) is a 404 on Pages.
- **Staging Worker**: `worker/src/staging-entry.ts` (`isCommunityShellPath`, which uses `parseCommunityPath`: the same
  shapes), **after** the staging session gate. Also forgives a missing trailing slash. Unknown shapes and files are the 404 page.

Kept on purpose: `/api/*` is never rewritten; `/manager/*` keeps its owner gate; the shell is
`noindex, nofollow` with `referrer: no-referrer`; no token ever appears in a path or query; the status page
reads the fragment once, then removes it from the address bar (so refreshing a status page needs the original link).

Known limits:

- **Cloudflare's own precedence between `_redirects` rules and assets is hosted-unverified**; the design makes it
  irrelevant (no rule can match a file). Checks: `docs/HOSTED-ACCEPTANCE.md` section 16.
- **Staging sign-in and the private status link (fixed).** A signed-out visitor opening `/community/status/#token` is
  redirected to `/staging/login?next=%2Fcommunity%2Fstatus%2F` (the server never sees the fragment; the query of
  other links, e.g. `?ref=`, is kept in `next`). The browser carries the fragment onto the sign-in page, a one-line
  inline script (allowed by the page's CSP by hash only) copies a well-formed fragment onto the form `action`, and the
  `303` after sign-in inherits it, so the resident lands on the same status page with the token intact. The token is
  never in a form field, query, cookie, storage, log, Referer or external link, and the sign-in page is
  `private, no-store`. `next` is a same-origin relative path only (no `//`, scheme, backslash, `/staging`, over 512
  characters). Verified in Chromium (`e2e/community-links.cjs` staging mode); Safari is a hosted check (section 15).
  The status page still removes the fragment from the address bar after reading it, so a refresh of that page needs
  the original link (by design). Production has no sign-in in front of public pages.

Tests: `src/test/community-links.test.ts` (round trips, Pages emulation over a synthetic site and, when
`.output/public` exists, the real build, including "no rule matches a real file"), `worker/test/community-links.test.ts`
(staging Worker with a fake `ASSETS`), `worker/test/status-bounce.test.ts` (redirect, `next`, CSP hash, caching,
production), `worker/test/final-backend.test.ts` (routing classes, owner-path spelling), `e2e/community-links.cjs`
(real browser, direct open + refresh, the real sign-in bounce, both hosts).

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

## The private status link in the browser (final review)

- One private link identifies one reservation: the token is the only key (the status address has no reservation id). The status page reads it from the URL fragment, asks the server with `POST /api/public/status` (token in the body only) and **leaves the fragment in the address bar**: the address bar is the saved link, so bookmarking, copying the address, "Add to home screen" and reload all reopen the appointment in any browser. A "Copy private link" button on the acknowledgement and on the status page copies the same address. A fragment is never sent to a server or in a `Referer`; the community pages are also `no-referrer`, and the "Open status page" link carries `rel="noreferrer"`.
- The token is never kept in browser storage (no `sessionStorage`, `localStorage` or cookie), never in a URL path or query, a request header, a log line or analytics.
- Another link pasted into the same tab (the fragment changes): the new token replaces the old one at once; the previous reservation is never shown for it.
- Invalid, expired, revoked or unknown token: the server answers the same generic "not found"; the page says "We couldn't find that appointment." A rate-limited read (HTTP 429) says "Please try again shortly." and keeps any answer already on screen. A network error offers "Try again". A status address with no fragment at all explains that the private link is needed (it is not presented as a blame message). A malformed fragment is never sent. A token in the path or query string is ignored.
- The status page re-checks when the tab is shown again (visibility, focus, back/forward restore, back online) and has a "Check again" button with the time of the last check, so an owner confirmation appears without a manual reload. No polling.
- There is no resident account, so there is no logout. Anyone with the address can open the appointment, which is why the page says to keep it private; browser history on a shared device keeps the address like any other bookmark.
- The Worker logs no request data (`FINAL-BACKEND.md` B-15). Real Safari behaviour stays a hosted real-device check (`HOSTED-ACCEPTANCE.md` 18.3).
- Where to park: the confirmed status and the visit page show the visit's own parking text, or the community's default when the visit has none.
