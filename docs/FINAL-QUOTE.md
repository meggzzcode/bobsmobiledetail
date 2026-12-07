# Final quote-journey cycle

Scope: the public quote form, shared pricing/recommendation logic and the Worker's public inquiry path. Local only
(demo build, and the real Worker code with an in-memory D1 and mocked Turnstile). Nothing here is hosted, real-device or
production evidence. All data is fictional.

## Findings

| #   | Finding                                                                                                                                                   | Class                 | Status                                                                                                                                                   |
| --- | --------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | After a lost answer, an edited resend got `conflict` and silently became a second inquiry                                                                 | defect                | Fixed: the customer chooses "keep the earlier request" (original answers replayed: one inquiry, original reference) or "send as a new request"           |
| 2   | The conflict answer must not reveal a reference or details                                                                                                | defect                | Fixed/kept: Worker returns a plain 409; the browser recovers its reference by replaying the original                                                     |
| 3   | A tap on "Back to summary" could send the whole request (React reused one DOM button for Back-to-summary and Send, so the tap activated Send)             | defect                | Fixed: distinct `key`s on the three buttons; regression test + e2e scenario F                                                                            |
| 4   | Recommendation and upgrade ignored what a service covers (Exterior Shine to Thorough Clean upgrade; inside and outside answered with an interior service) | defect                | Fixed: services carry a `scope` parsed from the owner's Focus text; recommendation and upgrade respect it; combinations say Bob recommends the right one |
| 5   | Selecting a service that does not cover a stated concern gave no explanation                                                                              | usability             | Fixed: `coverage-note`; the selection is never changed for the customer                                                                                  |
| 6   | Estimate wording mixed "Not a final total" with unknown travel; unknown travel could read like a total                                                    | defect                | Fixed: subtotal plus "Travel: to be confirmed" and one note; included/flat/ZIP travel shows a complete total                                             |
| 7   | Vehicle step gave no examples for SUV vs large SUV; make/model purpose unclear                                                                            | usability             | Fixed: short examples (no outside facts), hint that the category you pick decides pricing                                                                |
| 8   | "Optional" shown twice on extras                                                                                                                          | usability             | Fixed                                                                                                                                                    |
| 9   | Phone "wrong format" report                                                                                                                               | defect                | Root cause was the e2e's injected rejection ("abc"), not a client/server mismatch. Validators are now literally shared (`src/shared/inquiry.ts`)         |
| 10  | Server-refused fields not mapped to form fields/messages                                                                                                  | usability             | Fixed: `serverFieldErrors`; a value the form accepts is never called the wrong format                                                                    |
| 11  | Acknowledgment photo prompt claimed more than known; two Call/Text actions                                                                                | usability             | Fixed: one Text and one Call, asks for the reference                                                                                                     |
| 12  | Submission id is lost on page reload (in memory only, by AGENTS.md design)                                                                                | preference            | Documented residual limit: a reload after a lost answer can produce a second inquiry; Bob sees both                                                      |
| 13  | Real catalogue has no other exterior-focused service                                                                                                      | missing business info | No exterior upgrade is offered; owner may add one via `upgradeTo`                                                                                        |
| 14  | Real travel policy is "confirm"; configured travel not testable in the committed build                                                                    | missing business info | `e2e/quote-travel.cjs` on temporary builds                                                                                                               |

No migration was added.

## Exercised

- Customer scenarios A to F (`e2e/quote-scenarios.cjs`, demo and live-form): busy parent, pickup owner, pet owner, ZIP outside the area, Help me choose, customer who changes their mind (edit vehicle, service, timing).
- Lost answer: unchanged resend, keep earlier, send as new (`e2e/quote-server-errors.cjs`, real Worker code).
- Travel included / flat $25 / ZIP zones A, B and outside (`e2e/quote-travel.cjs`, temporary builds at 390 and 1440, all pass).
- axe (wcag2a/aa) 0 violations at 390 and 1440 on steps 1 to 3 and the success page; no horizontal overflow at 360 and 320.
- Evidence screenshots (local demo): see `INDEX.md` in the scratchpad `evidence-final/quote/` folder.

## Regression tests added or changed

- `worker/test/duplicate-submission.test.ts` (new): replay returns the original reference, conflict reveals nothing, one stored row.
- `src/test/quote-final.test.tsx` (new): shared phone/email rules, estimate wording per travel state, vehicle examples, labels, acknowledgment.
- `src/test/quote-flow.test.tsx`: conflict choices, "Back to summary never sends", edit flows.
- `src/test/pricing.test.ts`: scope parsing, recommendation, scope-preserving upgrades.
- `worker/test/quote-server-errors.test.ts`, `e2e/quote-scenarios.cjs`, `e2e/quote-server-errors.cjs`, `e2e/live-flow.cjs`, `e2e/quote-travel.cjs`.

## Hosted acceptance items

Not verifiable locally; check on the hosted staging, with fictional data only:

1. Send a quote, then block the response (offline after tap): reopen the form on the same page, tap Send: one inquiry in the manager, same reference shown.
2. Same, but edit a field before resending: the "earlier request" panel appears; "Keep the earlier request" shows the original reference and the manager still has ONE inquiry; "Send as a new request" yields two.
3. Edit a vehicle from the summary on a real phone: "Back to summary" returns without sending anything.
4. Confirm the Worker and the site show the same `pricingVersion` after any price or Focus edit.
5. With real travel settings (when the owner provides them), confirm the summary reads Included, a fee, or "to be confirmed" as configured.
6. Real-device keyboard and screen-reader pass of the three steps and the earlier-request panel.
