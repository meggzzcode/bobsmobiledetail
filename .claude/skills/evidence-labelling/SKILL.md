---
name: evidence-labelling
description: Keep real evidence and simulated evidence apart in every report. Agent walkthroughs, test personas and Chromium emulation are labelled as such and never presented as customers' views or real demand. Use when writing any test, review, usability or outcome report, and before saying something works, is liked or will sell.
---

# evidence-labelling

Bob decides from what we tell him. A confident sentence resting on a simulated walkthrough misleads him as surely as an invented review misleads a visitor.

## Labels (use one per claim)

- **VERIFIED**: observed this pass, with the command, URL or screenshot that shows it.
- **REPORTED**: an agent or person said so; not re-observed. At best "pending verification".
- **SIMULATED**: an agent walkthrough, test persona or emulated browser (Playwright/Chromium, emulated phone). Useful for finding defects; says nothing about real customers.
- **GENUINE**: something a real person did or said (Bob, a real customer, a real phone and screen reader). Record source and date.
- **NOT VERIFIED / BLOCKED**: needs a hosted setup, a real device, an account or Bob.

## Rules

1. Keep SIMULATED and GENUINE in separate tables and separate counts. Never add them together.
2. Simulated personas are good for "this step is confusing" and bad for "customers will like it", "this will convert" or "this feels trustworthy". Write feelings as design intentions, not as findings about people.
3. A real-device, hosted or screen-reader claim needs that exact evidence; otherwise write NOT VERIFIED. Never claim anything about a system you did not observe (the live host, email, notifications).
4. Implementers do not score their own work; a self-score is discarded in favour of an independent reviewer.
5. Never create sample reviews, testimonials, counts or quotes and present them as real. Fictional demo content stays labelled fictional (see `honest-persuasion-guardrails`).
6. No scores or predictions in the product itself; in reports, give counts and observations, not invented percentages.
7. Reports end with a limits line: what was not tested and why (see `release-verification` item 8).
