---
name: mobile-owner-app-design
description: Build or review any Manager screen that will be used on a phone between jobs: density, touch targets, sheets, keyboard, fixed navigation, long content. Use for every Manager UI change.
---

# mobile-owner-app-design

**Purpose.** A working app a busy owner can operate on an iPhone one-handed, not a miniature desktop dashboard.

## Method
1. Design the 390 px view first. Decide what must be visible without scrolling (urgent work, next job, principal action).
2. Prefer compact grouped lists with clear headings over a bordered card per fact.
3. Put frequent actions within thumb reach and in the first viewport where practical; infrequent actions go in a compact menu.
4. Test with the keyboard open and a short viewport: the final action must stay reachable and not be covered by the bottom nav.
5. Run states: empty, one record, many records, long names/addresses/services, large prices, loading, error, saved, cancelled.

## Standards
- Inputs and body text at least 16 px (prevents iOS zoom). Frequent targets about 44 px.
- Safe areas respected. Sheets scroll and trap focus. Status never by colour alone.
- Headers compact; no decorative welcome panel; no decorative icons.

## Common mistakes
- Desktop columns stacked on mobile. Sticky elements stacked until little content remains.
- Tiny secondary text carrying essential information. Hover-only affordances.

## Verification
Playwright at 320/360/390/430 plus 390x560, tap/scroll/keyboard checks; overflow assertions; screenshots read by you.

## Done when
Every ordinary owner task is doable on a phone without zooming, hunting or a desktop.

## References
Existing Manager shell, bottom nav and Sheet component are the patterns to reuse.
