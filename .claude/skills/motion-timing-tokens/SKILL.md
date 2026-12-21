---
name: motion-timing-tokens
description: One shared easing family and duration scale (as CSS custom properties) so every animation on the site feels like the same hand. Use whenever adding or editing any transition or animation.
---

# motion-timing-tokens

Consistent timing is what separates "designed" from "assembled". Define once; use everywhere; never hard-code a new curve.

## Tokens (proposed; add to `src/styles.css` `:root`, then migrate existing values)

```css
:root {
  --ease-out: cubic-bezier(0.22, 1, 0.36, 1); /* things arriving */
  --ease-in-out: cubic-bezier(0.65, 0, 0.35, 1); /* things moving across the screen */
  --dur-fast: 150ms; /* hover, focus, press */
  --dur-base: 300ms; /* small reveals, toggles */
  --dur-slow: 600ms; /* section reveals */
  --dur-cinema: 1200ms; /* one hero moment per page at most */
  --stagger: 60ms; /* between sibling reveals, max 5 siblings */
}
```

## Rules

- Press/hover/focus feedback: `--dur-fast`, never longer.
- Reveals translate at most 16 px and fade; no scale-bounce, no overshoot.
- One `--dur-cinema` moment per page. Everything else is fast/base/slow.
- Scroll-linked motion uses `linear` easing (progress is the easing).
- All motion off or reduced under `prefers-reduced-motion: reduce`; essential state changes keep a plain instant change.
- Never animate `width`, `height`, `top`, `left`; use `transform` and `opacity` (see `motion-performance-budget`).

## Verify

`grep -rn "cubic-bezier\|transition:" src` returns only token use (or documented exceptions); reduced-motion pass in Playwright; `premium-polish-review`.
