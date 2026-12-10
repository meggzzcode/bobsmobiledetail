---
name: task-based-usability-testing
description: Run goal-based walkthroughs of the real rendered app with Playwright, before and after changes. Use for baseline testing, verification of a correction, and regression of a journey.
---

# task-based-usability-testing

**Purpose.** Establish how the product behaves when operated, with honest labelling of what kind of test it was.

## Method
1. Write the task as a goal only. Start from the ordinary starting screen. Do not read the source to find the path before the first attempt.
2. Record: start screen, first action, expected vs actual, meaningful interactions, unnecessary scrolling, wrong navigation, repeated entry, confusing wording, unclear next action, missing info, approximate time and conditions, unaided completion.
3. Check the persisted outcome (record exists, state right), not just that a button responded.
4. Classify Pass / Friction / Fail. Keep screenshots as evidence.
5. Repeat the same task after the change and compare.
Technique (from the official webapp-testing skill): wait for network idle before inspecting dynamic pages, discover selectors from the rendered page, use role/text locators, always launch headless, close the browser. Project rules: serve a build, wait for hydration on prerendered forms (see e2e/live-flow.cjs hydrated()/arm()).

## Standards
Label every result: local demo, local Worker-backed, agent walkthrough (not a human study), hosted (only if Cowork supplies it), real device (only if the owner supplies it). Desktop emulation is not iPhone testing. Never invent human data.

## Common mistakes
Reporting success because a button reacted; testing only the happy path; full-page screenshots as proof of usability; blaming an intermittent failure on timing without a cause.

## Verification
Register entries have reproduction steps and an expected regression test.

## Done when
Before/after table for each task with interactions, scrolling, wrong turns and outcome, honestly labelled.

## References
Official: anthropics/skills webapp-testing (reviewed 2026-12-10; its Python helper not needed, Playwright for Node is already installed and used by e2e/).
