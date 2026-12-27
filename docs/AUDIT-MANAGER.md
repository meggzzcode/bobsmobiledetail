# Owner Business Manager: final product-quality audit

Scope: the owner Manager for Bob on an iPhone (Home, Schedule, Inquiries, More). Targeted corrections only: no redesign, no new
features, no new primary tabs. Fictional data throughout; nothing was pushed, deployed, submitted or sent.

Classification: **D** defect, **U** usability weakness (both fixed); **P** preference, **M** missing business information,
**H** hosted-unverified (not changed).

## Findings

| #   | Area                   | Finding                                                                                                                                                                                                       | Class | Result                                                                                                                                                                                                                                 |
| --- | ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 35  | Header branding        | Header already shows the approved logo ONLY when `business.logo` is listed in `media.json` `approvedUploads` (guarded by `manager-branding.test.ts`). `approvedUploads` is empty, so the text wordmark stays. | M     | Unchanged. Dependency: owner approves the logo in the media workflow; the compact header image then appears with no code change.                                                                                                       |
| 36  | Home                   | The three number tiles sat above Today's work, were tall, had mixed labels ("New inquiries" vs the chip "New") and did not say that New is not part of Needs a response.                                      | U     | Today's work is first. Three compact tiles (one number, one label, 64px, one link each), labels from one list, and a one-line note: Needs a response = contacted or quoted, so it does not include New; a due follow-up can be either. |
| 36  | Filters (server)       | `GET /api/owner/inquiries?filter=<anything unknown>` returned EVERY inquiry (undefined status list), and the filter-only call (`filter=due`/`dated`, no `limit`) also returned everything.                    | D     | Fixed in the Worker: unknown filter is `400`; `due`/`dated` always use the search path; `searchInquiries`/`listInquiries` return nothing for an unknown filter. The demo twin matches nothing too.                                     |
| 66  | One definition         | Status lists were defined twice (Worker and client).                                                                                                                                                          | U     | `src/shared/inquiry-filters.ts` is the one table used by Worker SQL, the demo store and Home counts. Chips keep the one-row + Filters sheet layout (already compact).                                                                  |
| 37  | Appointment card       | One shared `AppointmentCard` already served Home, Schedule and the customer record, but had a separate "View" button next to Call/Text/Directions and a Complete job button on every confirmed job.           | U     | Card body is one button (`View appointment: name, time, status`, chevron). Call/Text/Directions are siblings, not nested. One job action only: Complete job, and only once the appointment has started.                                |
| 38  | Job completion safety  | A future appointment had a one-tap-reachable Complete job on Home, Schedule and the record.                                                                                                                   | D     | Upcoming: only View appointment. In the detail, "Complete job early" opens the existing sheet with an explicit "work is already done" checkbox. Amount left empty stays `null` (never revenue). No time restriction.                   |
| 39  | Schedule               | Dots under dates had no meaning; today and selected looked alike when different.                                                                                                                              | U     | Up to three dots (one per item), a legend line, each day named "n appointments / nothing scheduled, selected, today" for screen readers, selected = solid, today = dashed outline (`aria-current="date"`).                             |
| 40  | Sticky nav / sheets    | Main content already clears the bar. Focused fields did not know about the bar; iOS keyboards cover a bottom sheet; opening a sheet focused its first field (keyboard pops up).                               | U     | `scroll-padding-bottom` = bar + safe area; the sheet tracks the visual viewport (lifts above the keyboard, limits its height) and opens focus on the sheet, not a field. Checked by `navcheck` (below).                                |
| 41  | Inquiry detail         | Long, equal-weight page: all sections, six status buttons, an always-open follow-up, referral, notes and a Delete button; a completed record looked like a new one with Prepare quote prominent.              | U     | Reorganised below.                                                                                                                                                                                                                     |
| 42  | Status control         | Six large status buttons.                                                                                                                                                                                     | U     | Status shown next to the name + one "Change status" sheet with all six statuses (no pipeline). The relevant next action is separate.                                                                                                   |
| 43  | Progressive disclosure | Empty follow-up date, referral select and notes box were always expanded.                                                                                                                                     | U     | Follow-up: date line (overdue stays visible) or "Add follow-up". Referral: partner link or "Add referral". Notes: shown when present, else "Add private note". Completed service: one summary row with edit.                           |
| 44  | Status vs appointments | A customer with an upcoming appointment could be set to Completed/Closed by hand (a contradictory record), and deleted (the appointment vanished silently).                                                   | D     | Worker: `PATCH status completed/closed` and `DELETE` return `409 bad_state` while a requested/confirmed private appointment exists (smallest fix, same pattern as partnership visits). The app explains it and disables the option.    |
| 45  | Delete                 | Delete sat in the main flow with a one-line confirmation.                                                                                                                                                     | U     | One small "Delete this inquiry" link at the end of the record. Confirmation lists what goes (see Delete rules). Owner API only; reviewers and the public have no route to it.                                                                                 |
| 46  | Prepare quote          | Engine wording ("quote amount", "itemize", "draft quote").                                                                                                                                                    | U     | "Your price for this customer", "Your total price", "Break the price down (optional)", "Save price" (or "Save for later" when no price). Website estimate / your price / agreed price / actual amount stay separate.                   |
| 47  | Unknown components     | Unknown warning was long.                                                                                                                                                                                     | U     | Exactly "Enter your total price, including any travel or additional work." plus the named items; gone as soon as a valid total is entered.                                                                                             |
| 48  | Mileage                | Fine functionally.                                                                                                                                                                                            | P     | Kept: policy line, one distance input, one worked-example line. Evidence needs a mileage policy (built separately for the screenshot).                                                                                                 |
| 49  | Communication          | `tel:`/`sms:` use E.164; the sms body uses the iOS `?&body=` separator; copy falls back to selecting the text; nothing is sent; opening a message app never records. "I sent this quote" is the only record.  | -     | Verified (existing tests + e2e), no change beyond wording.                                                                                                                                                                             |
| 35  | Mobile feel            | -                                                                                                                                                                                                             | -     | Header unchanged; working information comes first on every touched screen.                                                                                                                                                             |
| H   | Real iPhone keyboard   | The visual-viewport logic is verified by emulating a 420px visual viewport in Chromium, not by a real iOS Safari keyboard.                                                                                    | H     | To check on a real iPhone: open Prepare quote, tap "Your total price"; the sheet should sit above the keyboard with Save price reachable.                                                                                              |
| H   | Hosted Access / Worker | `409` rules and server filters are tested through the real Worker handler + D1 shim, not on Cloudflare.                                                                                                       | H     | Unverified on the hosted Worker.                                                                                                                                                                                                       |

## Inquiry detail, by status

Top: name, status badge, Change status, reference. Then vehicle, requested service with the website estimate, concerns,
appointment preference (hidden once agreed or finished), contact with the preferred method first (Text / Call / Email),
then the next steps, then supporting records (upcoming appointments, completed service, history, follow-up, referral, notes,
Manage this record, price breakdown).

| Status                  | Principal action                                    | Other actions                                                             |
| ----------------------- | --------------------------------------------------- | ------------------------------------------------------------------------- |
| New / Contacted / Quote | Prepare quote (or Review quote / Open quote)        | Arrange appointment; the message and "I sent this quote" are in the sheet |
| Appointment agreed      | View appointment (Arrange appointment if none yet)  | Arrange another appointment, Open quote                                   |
| Completed               | Arrange another appointment                         | Open quote (if one exists); completed service summary with edit           |
| Closed                  | Reopen this inquiry (asks first; goes to Contacted) | history and notes below                                                   |

"Communicate quote" is the Send step inside the price sheet rather than a third button on the page.

## Delete rules (verified against `worker/src/inquiries.ts`)

- Deleting a customer removes the record, its quote, its notification log and **every appointment with that `inquiry_id`**,
  including finished jobs. The confirmation says so.
- Customers referred by a deleted partnership are kept (only `partner_id` is cleared). Other customers and the referring
  partner of a deleted customer are untouched.
- NEW: a customer with an upcoming (requested/confirmed) private appointment cannot be deleted (409); cancel or complete first.
- Tests: `worker/test/owner-quote-flow.test.ts` (audit describes), `worker/test/scheduling.test.ts`.

## Tap counts (demo, 390px, `e2e/owner-quote-flow.cjs`)

List, open inquiry, Prepare quote, Save price, Copy, I sent this quote, Arrange from quote, Save appointment, Done, then job completion.

| Flow                                    | Before | After | Note                                                                                                                      |
| --------------------------------------- | ------ | ----- | ------------------------------------------------------------------------------------------------------------------------- |
| List to completed job (typing excluded) | 12     | 14    | +2 is deliberate: the job was in the future; it now needs View appointment, Complete job early and the confirmation tick. |
| Status change to Contacted              | 1      | 2     | Change status, then the status (six buttons are gone from the page).                                                      |

Owner scenarios and where they are automated: morning review (Home counts equal their lists: `manager-owner-quote.test.tsx`,
`owner-quote-flow.test.ts`, `mobile-flow.cjs`); new request, straightforward quote and mileage quote
(`owner-quote-flow.cjs`, `manager-owner-quote.test.tsx`, mileage maths in `worker/test`); appointment without walking statuses and
completed job with/without amount (`owner-quote-flow.test.ts`, `manager-core.test.tsx`); returning customer search and new
appointment (`mobile-flow.cjs`, `live-flow.cjs`).

## Accessibility and checks

- axe (wcag2a/aa, 2.1 AA) at 390, 320 and 1440 on list, detail, Prepare quote and Arrange appointment: no violations
  (`owner-quote-flow.cjs`, `AXE=<axe.min.js>`).
- Card body is one named button (no nested controls); touch targets >= 44px; sheets keep Radix focus trap and return focus;
  animations already honour reduced motion.
- Sticky bar: iPhone 14 and iPhone SE emulation, viewport scrolling (not full-page shots): the last content ends above the bar on
  Home, Schedule, Inquiries, inquiry detail and More; Save price is reachable in the sheet; a 420px visual viewport lifts the
  sheet above it (`e2e/manager-nav-check.cjs <url>`; logic in `Sheet.tsx`).

## Results

`tsc` clean; Prettier clean; ESLint 0 errors; Vitest 67 files / 1268 passed; `build:static` ok; `e2e/mobile-flow.cjs`,
`manager-detail-pages.cjs` (demo and live), `owner-quote-flow.cjs` and `live-flow.cjs` all passed. In this shared sandbox
`npm run test:e2e` could not keep its four Worker servers alive (another session's jiti processes share the machine), so
`live-flow`, `manager-detail-pages live` were run by hand against their own servers (`E2E_ROOT=... PORT=... jiti e2e/local-server.ts`);
`quote-server-errors.cjs` and the staging `community-links.cjs` were not re-run (they exercise the public quote form and
resident links, not touched here).

Evidence: `docs/audit-evidence/manager/*.jpg` (390 and 1440), `docs/audit-evidence/recordings/*.webm`.

## Remaining

- Real iPhone Safari keyboard and Home Screen app behaviour (H).
- Header logo waits for logo approval (M).
- Cancelled appointments are hidden from the agenda (they are in the appointment detail's undo flow only); community visits show once per visit.
