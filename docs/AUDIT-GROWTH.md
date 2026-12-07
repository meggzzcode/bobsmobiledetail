# Growth and community pages: final product-quality audit

Scope: Growth (`/manager/growth`), partnership and visit pages, Promote materials, and the resident
community pages (`/community/*`). Targeted corrections only; no new features. Evidence:
`docs/audit-evidence/growth/*.jpg` (390 px phone emulation and 1440 px) and
`docs/audit-evidence/recordings/*.webm`. Everything used fictional data. Nothing was pushed, deployed,
submitted or sent; the Worker ran only as the local in-memory D1 shim (`e2e/local-server.ts`).

## What changed

Growth is one static page with three views chosen by `?section=` (no new routes, no new Manager tab; still
reachable from Home and More). Validation lives in `src/features/manager/links.ts` (`growthSearch`,
`growthLink`).

| View                    | URL                                                 | Contents                                                                                                                                                                                   |
| ----------------------- | --------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Overview                | `/manager/growth/`                                  | Short intro, "Needs your decision" shortcut, three numbered entries with one-line status                                                                                                   |
| 1 My partnerships       | `?section=partnerships`                             | Needs attention (visit requests, follow-ups due), proposed visits, upcoming confirmed visits, in conversation, active, saved prospects; previous visits and closed opportunities collapsed |
| 2 Find new partners     | `?section=find`                                     | Add a potential partner, short researched cards (details behind one control), seven discovery categories                                                                                   |
| 3 Promote your business | `?section=promote` (+ `partner`, `visit`, `intent`) | Choose a partnership, then six intents: share a visit, flyer, community booking link, QR code, review request, referral message                                                            |

The page is titled "Grow My Business" to match the Home and More label (it used to say "Growth").

## Page length (390 px wide, full page height)

| Screen                           | Before                   | After                                           |
| -------------------------------- | ------------------------ | ----------------------------------------------- |
| Growth (one page)                | 5391 px (5502 px at 360) | overview 868 px (888 at 360)                    |
| My partnerships                  | in the 5391 px page      | 915 px                                          |
| Find new partners                | in the 5391 px page      | 2091 px (3204 px with one prospect opened)      |
| Promote your business            | in the 5391 px page      | 1067 to 1458 px, depending on the intent opened |
| Partnership detail (Sample Oaks) | 6089 px                  | 2622 px                                         |

## Findings

Classification: D defect, U usability weakness, P preference, M missing business information,
H hosted-unverified.

| #   | Class | Finding                                                                                                                                                                                                                                       | Result                                                                                                                                                                                                                                           |
| --- | ----- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 1   | U     | Growth was one 5400 px page mixing partnerships, research, directories, promo and messages                                                                                                                                                    | Fixed: overview plus three views                                                                                                                                                                                                                 |
| 2   | U     | Growth list repeated the same follow-up twice and showed a visit already under "needs attention" again                                                                                                                                        | Fixed: follow-ups due join "Needs your attention"; later ones stay on the row; no duplicate visit rows                                                                                                                                           |
| 3   | U     | Prospect cards showed 8 blocks (research, message, confirm list, dates) before any decision                                                                                                                                                   | Fixed: card shows name, type, location, short relevance, next step; details, outreach message, things to confirm, sources and Save are behind one control. Source verification, "not contacted" marker and the disputed-phone rule are unchanged |
| 4   | U     | Seven category cards each listed their links permanently                                                                                                                                                                                      | Fixed: compact toggle buttons (`aria-pressed`); the chosen one shows its links and guidance                                                                                                                                                      |
| 5   | D     | Adding a potential partner by name gave no confirmation once the list moved                                                                                                                                                                   | Fixed: status line "Added X to My partnerships" with an Open link                                                                                                                                                                                |
| 6   | U     | Promote listed every partnership with link, message, QR and flyer stacked (partner detail was 6089 px)                                                                                                                                        | Fixed: intent-based view; partnership detail now shows just the community link plus a "Flyer, QR code and messages" entry that opens Promote for that partnership                                                                                |
| 7   | D     | The private-quote alternative on resident pages never carried the partnership `ref`: it passed the community id, which is not a quote code, so attribution was silently dropped                                                               | Fixed with the smallest Worker change (see below)                                                                                                                                                                                                |
| 8   | D     | Direct open of `/manager/growth/?section=…` would mismatch the prerendered HTML (React 418)                                                                                                                                                   | Fixed: first render is the overview, the view applies after hydration (`useHydrated`)                                                                                                                                                            |
| 9   | D     | `e2e/local-server.ts` did not apply the Pages `/community/*` rewrite, so resident pages 404 there                                                                                                                                             | Fixed in the test harness only                                                                                                                                                                                                                   |
| 10  | D     | axe heading-order on Promote (h2 then h4)                                                                                                                                                                                                     | Fixed                                                                                                                                                                                                                                            |
| 11  | P     | Resident pages have in-sentence phone and email links 27 to 35 px tall                                                                                                                                                                        | Left: inline links in running text meet WCAG 2.5.8 (24 px); buttons are all at least 44 px                                                                                                                                                       |
| 12  | P     | On a visit with many times the Confirm and Close buttons sit below the list                                                                                                                                                                   | Left: with 4 to 6 times it is one scroll; the Growth overview and Home give a 4-tap path (below)                                                                                                                                                 |
| 13  | M     | Flyer uses the text wordmark, not a logo. `business.json` has no approved logo and `media.json` `approvedUploads` is empty, so the approved-logo rule keeps the wordmark. Embedding a logo in the flyer also needs it converted to a data URI | Dependency: owner approval of `/uploads/bobs-mobile-detail-logo.webp`                                                                                                                                                                            |
| 14  | M     | Review request messages keep `{{reviewUrl}}` and `{{customerName}}` visible ("Fill in before you send") because no review link is configured                                                                                                  | Dependency: owner supplies the public review link                                                                                                                                                                                                |
| 15  | H     | Real Cloudflare Pages rewrite for `/community/*`, Web Push, Access sign-in, D1 under real concurrency                                                                                                                                         | Unverified here; local emulation and the Worker handler over the SQLite shim only                                                                                                                                                                |

### Worker contract change (smallest fix, reported)

`worker/src/community.ts`: the public community payload, the public visit payload (`community`) and the
resident status payload now include `quoteRef`, the partnership's quote-link code or `null`. It is the same
code that appears in `?ref=` links the owner already shares, so it exposes nothing new. The resident pages
use it for "Request a private detail" so the private quote keeps partner attribution; without a quote link
the plain quote form is used. Additive only; no schema or migration change. Covered by
`worker/test/scheduling.test.ts` ("public quote attribution") and the public-payload key list test.

## Promote: correct URLs and QR codes

Every link comes from `src/shared/community-paths.ts` builders through `features/toolkit/promo/links.ts`.
With a final public address, the QR target is printed under each code. `growth-audit/qr.cjs` rendered the
QR from the page, decoded it with jsQR, and compared it with the printed address: confirmed visit,
proposed visit and community page all decoded to exactly
`https://www.bobsmobiledetail.example/community/fixture-oak-ridge/…` (3 of 3). Without a final address the
view shows "Preview link (not final)", and QR, print and download stay off. Nothing contacts anyone: Copy
and Share only use the owner's own clipboard or share sheet.

## Community visit workflow (owner and resident), real Worker

`e2e/community-owner-flow.cjs` against a live build and `e2e/local-server.ts` (real Worker handler, in-memory
D1): create partnership, turn on community visits, arrange a visit (service, price, length, deadline), publish
as proposed, read the published link from Promote, then two residents request the same time at the same
instant. Result: exactly one request is stored; the other resident gets "That time has just been taken.
Please choose another available appointment." The winner's page says it is a request, not confirmed; the
status link keeps the token in the fragment only. The owner sees one request, confirms the visit with that one
customer, the resident status page then shows Confirmed, and the owner completes the job. 15 of 15 checks
passed. The Worker suite also covers competing requests, manual versus public races, atomic confirmation,
deadlines and double-completion.

Owner taps, no typing counted:

| Scenario                                                                                                         | Taps                                                          |
| ---------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------- |
| Create partnership to confirmed and completed visit (run above)                                                  | 11                                                            |
| "Community opportunity": Home, "Grow My Business" card, "Review Friday's proposed visit", Confirm visit, Confirm | 4                                                             |
| Resident request to confirmed (resident taps)                                                                    | pick time, Request this time, then open the saved status link |

## Resident pages review

Reviewed and unchanged apart from item 7: states checked on screen are the community page without a visit,
proposed visit, appointment selection, provisional request ("request, not a confirmed appointment"), confirmed
appointment, expired and closed visit; slot taken and submissions disabled are covered by the live run and by
`src/test/community-public.test.tsx`. Site tokens and header/footer are shared with the public site; the price
shown is the published per-vehicle price; no travel pricing or variable-duration extras appear; private status
tokens live in the fragment and no resident details are public (Worker privacy test).

## Accessibility

axe-core (wcag2a, wcag2aa, wcag21aa, best-practice) at 390, 320 and 1440 on overview, partnerships, find
(everything expanded, a category chosen), promote (all six intents open), partner detail, visit-new, proposed
and confirmed visit, and six resident states: 0 violations after the heading fix. No horizontal overflow at
any width. Expand and collapse use native `details` or buttons with `aria-expanded`/`aria-pressed`. Buttons
and summaries are at least 44 px; reduced motion removes the chevron rotation.

## Checks run

tsc clean; eslint and prettier clean on touched files; full vitest (updated `growth-ui`, `growth-promo-ui`,
worker scheduling tests); `npm run build:static` (demo and live variants); `e2e/community-links.cjs`,
`e2e/manager-detail-pages.cjs` (demo and live), `e2e/mobile-flow.cjs` (109 checks), `e2e/live-flow.cjs` (102
checks, Growth steps included), `e2e/community-owner-flow.cjs` (new).

## Not verified

Real hosting (Pages `_redirects`, Worker routes, Access), real devices and share sheets, printing on paper,
hosted Turnstile, web push, behavior of a real iOS Safari with the `?section=` URLs in an installed PWA.
