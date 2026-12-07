# Final cycle: Growth and community

Scope: resident community pages, community booking and scheduling concurrency, Find new partners, promotional
materials. Fictional data throughout; nothing was pushed, deployed, submitted or sent. The Worker ran only as
the Node SQLite D1 shim (`worker/test/d1-shim.ts`, `e2e/local-server.ts`).

Classification: D defect, U usability weakness, P preference, M missing business info, H hosted-unverified.

## Findings

| #   | Class | Finding                                                                                                                                                                    | Status                                                                                                                                                                                                                                                                                                                                                      |
| --- | ----- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | U     | Community page said Bob visits "on dates he proposes"                                                                                                                      | Fixed: "Convenient mobile detailing, right here in your community. Choose an upcoming visit and select a time that works for you."                                                                                                                                                                                                                          |
| 2   | D     | Proposed card said "Confirmed by Wednesday" although the visit may not proceed                                                                                             | Fixed: status "Proposed", "Decision by", action "Request a time", one line saying the time is provisional                                                                                                                                                                                                                                                   |
| 3   | D     | Confirmed visits used "Request a time" / "Request this time" although a successful submit directly CONFIRMS (label, server and stored status disagreed)                    | Fixed: confirmed visits say "Going ahead", "Book a time", "Book this time"; acknowledgment "Your appointment is confirmed" comes from the server's returned status                                                                                                                                                                                          |
| 4   | D     | A confirmed visit past its deadline looked like "All times requested" (the Worker, correctly, stops bookings at the deadline for both states)                              | Fixed wording: "Book by <deadline>" while open, "Booking closed" after; owner form now says remaining times can be booked until the same deadline                                                                                                                                                                                                           |
| 5   | D     | Suitability acknowledgment was enforced only by the checkbox, not by the Worker (direct POST skipped it)                                                                   | Fixed server-side (422 `invalid`); replays of an already stored request are exempt. Tests in `worker/test/scheduling.test.ts`                                                                                                                                                                                                                               |
| 6   | U     | "Decision deadline" / "Requested" vocabulary on result and status pages; private-link paragraph was long                                                                   | "Decision by", "Provisional"; section 29 wording kept with Copy link and Open status page                                                                                                                                                                                                                                                                   |
| 7   | D     | A canceled (previously confirmed) visit told residents "This proposed community visit will not be going ahead"                                                             | Fixed: "This community visit has been canceled."                                                                                                                                                                                                                                                                                                            |
| 8   | D     | Status page lost the private token on browser refresh (lead decision, backend finding)                                                                                     | Fixed: token kept in tab-scoped `sessionStorage`, see below                                                                                                                                                                                                                                                                                                 |
| 9   | D     | Flyer: the web address was one unbreakable token and was clipped at the card edge; CTA said "Request your appointment time" for confirmed visits; no duration or work area | Fixed: address broken at slashes (`wrapUrl`), "Request a time"/"Book a time", "Decision by"/"Book by", duration, "Where:" line; exported PNG decoded with jsQR                                                                                                                                                                                              |
| 10  | U     | Community flyer/share text were mechanistic ("visits X from time to time")                                                                                                 | Fixed wording; the permanent flyer is deliberately price- and date-less ("listed with each upcoming visit")                                                                                                                                                                                                                                                 |
| 11  | U     | Find new partners opened with a manual form                                                                                                                                | Researched opportunities first; manual entry behind one compact "Add partner" button                                                                                                                                                                                                                                                                        |
| 12  | D     | Canceling a confirmed visit left residents' records at "agreed" (Manager rule gap); demo twin did not move residents to agreed on confirm                                  | Fixed in Worker (same batch) and demo; a provisional request never counted; a second confirmed appointment keeps "agreed". Close/expire never made anyone agreed                                                                                                                                                                                            |
| 13  | P/M   | Flyer uses the text wordmark (no approved logo); review messages keep `{{reviewUrl}}`                                                                                      | Unchanged by design (owner approval/link needed)                                                                                                                                                                                                                                                                                                            |
| 14  | -     | Sample Oaks Apartments / Oak Ridge Commons                                                                                                                                 | Legitimate fixture: internal organization `p-207` "Sample Oaks Apartments", public name "Oak Ridge Commons (sample)". Promote builds everything from the SELECTED partnership (`PartnerIntents key={p.id}`, visits filtered by `partnerId`, community id from that partner's settings). Titles use the organization; public text/flyers use the public name |

Scheduling self-audit (section 37): no defect found in atomicity. The conditional-INSERT/UPDATE design held for
every path exercised below; the only changes were findings 5 and 12.

## Status-link refresh (lead decision)

The fragment is read once and removed from the address bar. The token is then kept in `sessionStorage` under
`bmd.community.status-token.v1`: tab-scoped, set only after `POST /api/public/status` succeeded, cleared when the
server refuses it or the fragment is malformed, never sent anywhere except that request body. A refresh reuses it; a
second tab or browser has no stored token and shows the generic "couldn't find that appointment" page.
Privacy trade-off: while the tab is open, script running on the same origin could read the token (there is no
third-party script on community pages and CSP is strict); it does not survive closing the tab. This is the only
browser storage on community pages (a test pins that). The staging sign-in bounce is the backend agent's.

## What was exercised

- `worker/test/community-scenarios.test.ts` (new, real handler + d1 shim, 10 tests): the sixteen scenarios with the
  resident status at every transition; confirm racing requests; close racing requests; canceled booking frees its
  slot; proposed-visit window held vs private bookings with adjacent times; private/block/visit proposal race (exactly
  one wins); confirmed visit stops at its deadline; Georgia DST (2027-03-14 adjacency, nonexistent and repeated hours);
  idempotent resident retries and triple completion; visit cancel returns agreed records.
- `src/test/community-public.test.tsx`, `growth-logic`, `growth-ui`, `scheduling-demo`: wording, Book vs Request
  agreement, status refresh/invalid/missing/second-tab, flyer address wrapping and wording, demo twin.
- `e2e/community-owner-flow.cjs` (now in `npm run test:e2e`): all sixteen scenarios through the browser and the real
  Worker, a test clock (`/__e2e/advance`, local harness only, restored at the end), refresh/invalid/missing token.
  Recorded resident-visible status: request = "Your request is received / Provisional"; after confirm and for a
  direct booking on a confirmed visit = "Your appointment is confirmed"; declined or expired = "This visit is not
  going ahead"; canceled = "This visit is not going ahead / This community visit has been canceled"; completed =
  "This appointment has been completed". Attribution: 3 completed jobs, $125 (65 + 60, the job with no amount is
  not counted as $0 or the price).
- Exported flyers (Download picture in Promote): jsQR decoded the QR of the proposed, confirmed and community flyers
  to the exact printed address (`/tmp/.../g-tools/flyer-export.cjs`).

## Decisions worth knowing

- The decision deadline is also the last moment to book on a confirmed visit (the Worker's rule since the original
  design; no schema change). It is labeled "Book by" on confirmed visits.
- Find new partners keeps the sample pack labeled "Sample entries with fictional organizations"; real researched
  packs use "Found from public information"; neither claims interest.
- `docs/E2E.md` already listed `community-owner-flow.cjs`; it was added to `scripts/run-e2e.mjs`, where it was missing.

## Hosted acceptance items

1. Real D1 under true concurrency: two phones request the same time within one second; exactly one succeeds.
2. Refresh of `/community/status/` after opening a real private link, on iOS Safari, and a second tab showing the
   generic message.
3. Print the flyer on paper and scan the QR with a phone; check the address is fully visible.
4. Pages `_redirects` for `/community/*` on the real host (unchanged from COMMUNITY-LINKS.md).
5. Decision-deadline expiry on the real clock (lazy expiry on first read after the deadline).

## Files outside my area

`scripts/run-e2e.mjs` (added the script), `e2e/mobile-flow.cjs` (Add partner click), `src/features/scheduling/format.ts`
(label constant), `src/test/live-client-contract` (suitability field in test input).
