# Open decisions and known gaps (Manager and quote form)

Source: two agent walkthroughs of the demo build (quote form on phone/desktop/320px; Manager at 390/1280/320). These are agent reviews, not user tests, real devices or hosted checks. Items marked FIXED are committed locally (not pushed).

## Needs an owner decision

1. **Follow-up reminder after an appointment is booked.** A customer moved to "Appointment agreed" can still show "follow-up due" on Home. Options: clear the date when an appointment is booked, hide due reminders for agreed records, or leave it (Bob may set follow-ups deliberately).
2. **Sample first-person wording** (Meet Bob on Home, Our story on About, "Thanks for trusting me…" on the quote confirmation). All are preview-only and labelled in the register; Bob rewrites or removes them. A reviewer noted the confirmation line reads like an invented quote: remove it, or keep it as a preview-only sample.
3. **Mascot in the Manager** (empty states, loading): only with Bob's approval of the artwork. No face or portrait of Bob is used anywhere.

## Known gaps, not built

- Search by vehicle or service (the vehicle lives in a stored snapshot, not a searchable column).
- Browser Back closes the whole screen instead of an open sheet (sheets are not history entries).
- The follow-up date sits low on the inquiry screen and saves instantly with little feedback.
- Two devices editing the same inquiry overwrite each other (no version check on status/notes).
- The demo store accepts status changes the live Worker refuses (demo/live rule parity).
- Home shifts down briefly when the third attention card loads (about 0.15 CLS in one measurement).
- Wording: "Prepare quote", "Your price for this customer" and "Review quote" name the same thing; bell, Inquiries and Home counts can differ.
- Nothing has been tested on a real phone, on hosted Cloudflare, with push notifications, or with real people (see FIVE-PERSON-TEST.md).

## FIXED locally

- Worker refuses "Quote provided" without a recorded price (409 needs_quote).
- Unsaved private note stays on screen if the save fails; refusals show the Worker's own reason; offline changes fail at once instead of hanging on "Saving…".
- Home no longer says "all clear" when community visits failed to load; attention count and edge accent; phone order puts Today's work after quick actions.
- Overlap message wording; Text/Preferred button no longer clips at 320px; reference search works without the hyphen (demo and Worker); health banner agrees with its rows; recorded-price confirmation scrolls into view; adding a customer no longer leaves the empty form in Back history.
- Quote summary heading says "Bob will quote this" when no price applies.
