---
name: frontend-performance-reliability
description: Protect first-interaction reliability and speed when changing public pages, forms or Manager screens: hydration, images, fonts, requests. Use on any change affecting load or interaction.
---

# frontend-performance-reliability

**Purpose.** Fast, stable, immediately usable pages; never trade reliable interaction for a score.

## Method
1. Identify the first legitimate interactions on the page (menu, service choice, step navigation, reservation button) and confirm each works on first tap with CPU and network throttled.
2. Measure comparable conditions before and after (Lighthouse/CDP lab data; say it is lab data). Target LCP 2.5 s.
3. Check image sizes and responsive variants, layout shift, font loading, request counts per load.
4. Keep immediate hydration on transactional quote and reservation pages.

## Standards
No decorative cost, no polling without need, no loss of history to cut requests, no performance claim without evidence.

## Common mistakes
Deferring hydration of an interactive page; optimising a number while a control is dead for the first seconds.

## Verification
Measured numbers with conditions, plus the throttled first-tap test.

## Done when
No material regression and first interactions work under slow loading; limits reported.

## References
e2e/ harness and existing performance notes in docs/.
