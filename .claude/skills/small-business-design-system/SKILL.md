---
name: small-business-design-system
description: Keep public and Manager UI cohesive: reuse tokens, button styles, cards, sheets, statuses, forms. Use before adding or changing any shared component or style.
---

# small-business-design-system

**Purpose.** One product feel with two densities (expressive public site, compact Manager).

## Method
1. Search src/components, src/styles and btn() for an existing pattern first.
2. Reuse; extend a variant only when two or more places need it.
3. Equivalent information gets equivalent hierarchy and wording everywhere (status labels, price formats, dates via shared utilities, Georgia time).
4. One primary treatment per view; secondary and destructive styles used consistently.
5. Use cards for meaningful records only; group the rest under headings.

## Standards
Tokens from the approved palette and the two type families. Buttons through btn() (tailwind-merge). Sheets via the shared Sheet. Statuses carry text as well as colour.

## Common mistakes
A new variant per screen; copying expressive public styling into the Manager; nested bordered panels.

## Verification
Grep for duplicate patterns; side-by-side screenshots of equivalent components; component tests unchanged or strengthened.

## Done when
No new one-off component where a shared one exists; equivalent states look and read the same.

## References
Official Design plugin design-system-management (concept only).
