---
name: owners-eye-review
description: The picky-owner pass. Catch the small defects Bob keeps spotting by eye (off-centre buttons, dead space, jargon, copy that contradicts a decision, leaked demo or test text, stale screens) before any screen or screenshot reaches him. Use after independent-design-critique and before reporting any customer-facing or Manager screen as ready.
---

# owners-eye-review

Automated checks measure what we thought to measure. Bob notices what we did not. Every catch he makes becomes a permanent check, so he never has to spot the same thing twice.

Keep the running list in `docs/OWNER-CATCHES.md` (create it on the first catch): one row per catch with the screen, what was wrong, and the check that would have caught it. Append the day it happens. Describe the defect; never paste customer data.

## Procedure (every changed screen, phone 390 first, then 1280)

1. **Cold read.** Someone with no project context sees only the screenshot and answers in one line each: what is this for, what would I tap, what do I not understand. Internal words (status codes, "opportunity", "pipeline", ids) are defects unless Bob himself uses them. Explain only what a decision needs.
2. **Geometry.** Button label and icon centred; button edges on the page gutters; stacked buttons equal width; centred and left-aligned groups not mixed in one block; no empty rectangles inside cards; one dominant action per screen.
3. **Zoom.** Crop to 2x: header, each button, card edges, badges, form fields, footer. Look for 1-4px offsets, clipped text, uneven padding, collisions with the fixed bottom navigation.
4. **Consistency.** The same component looks and reads the same everywhere (button colour and radius, status words, badge size). Flag any screen that disagrees with the real build or the latest decision.
5. **Decision check.** Search visible strings against `docs/OWNER-CONFIRMATIONS.md`, `docs/OPEN-DECISIONS.md` and `AGENTS.md` for contradictions: prices shown while `pricesConfirmed` is false, "instant" or "guaranteed" claims, urgency words, anything implying automatic messages, accounts, payments or AI. Copy describing a flow must match the flow as built.
6. **Leak scan.** No demo, test or placeholder text on a live build; no raw tokens, lorem, internal ids, or empty states that look broken.
7. **Readability.** Look at every line of text where it sits, at actual phone size: no small, thin, grey or coloured text over a busy or bright part of a photo. If a squint loses it, fix it. Automated contrast checks do not see text over photos.
7b. **Motion.** Each animation must have a purpose (see `motion-direction`); list any that do not.
8. **Regression.** Re-check every row of `docs/OWNER-CATCHES.md` against this round's screens and tick them.

Output: a table (screen, defect, evidence crop, severity, fix, check that would catch it next time). A round is not done while any earlier catch has regressed. Label what was looked at honestly: rendered screenshot viewed, or "not visually inspected". This is a review of what was seen, not a result from real customers.
