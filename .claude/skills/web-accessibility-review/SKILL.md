---
name: web-accessibility-review
description: Review a changed screen for WCAG 2.2 AA problems with automated and manual checks. Use for every materially changed public or Manager screen.
---

# web-accessibility-review

**Purpose.** Make the site and Manager usable with keyboard, screen reader, low vision, large text, motor limits.

## Method
1. Automated: run axe-core in the existing e2e harness (E2E_AXE; axe-core is loaded offline from /tmp/claude-0/axe/node_modules/axe-core when present, it is not a repo dependency) with wcag2a, wcag2aa, wcag21aa, wcag22aa and best-practice tags on each state (default, open sheet, error, empty).
2. Manual: keyboard-only pass (order, visible focus, no traps, Escape closes sheets, focus returns to the trigger), accessible names, labels and error associations (aria-describedby, role=alert), selected-state semantics (aria-current/pressed/checked), heading order, image alt, status announcements, reduced motion, 200% text, 320 px reflow, 44 px / 24 px minimum targets, contrast of text and UI parts.
3. Fix real defects inside the affected functionality; re-run.

## Standards
Not colour alone. Errors name the field and the fix. Dialogs trap and restore focus. Status messages use role=status/alert where useful.

## Common mistakes
Treating a clean axe score as compliance; ignoring axe 'incomplete' items without saying so; fixing contrast with a new colour outside the brand tokens (adjust usage, not palette).

## Verification
List actual violations, workflow affected, fix, and evidence. State what was not verified (no screen reader, no real device).

## Done when
No unresolved violation in changed screens; limits of the review stated.

## References
Official Design plugin accessibility-review quick reference reviewed; standard raised to WCAG 2.2 AA.
