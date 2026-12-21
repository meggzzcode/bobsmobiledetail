---
name: motion-timing-tokens
description: One shared easing family and duration scale (as CSS custom properties) so every animation on the site feels like the same hand. Use whenever adding or editing any transition or animation.
---

# motion-timing-tokens

Consistent timing is what separates "designed" from "assembled". Define once; use everywhere; never hard-code a new curve.

## Existing tokens are canonical

`src/styles.css` already defines `--motion-fast: 180ms`, `--motion-base: 500ms`, `--motion-slow: 700ms`, `--ease-out: cubic-bezier(0.22, 0.61, 0.36, 1)` and `--reveal-distance: 10px` (see `docs/DESIGN-SYSTEM.md`). Use these. Do not add a parallel set or change their values without the owner/designer deciding it.

## Possible additions (propose first; do not edit CSS on this skill's say-so)

```css
:root {
  --ease-in-out: cubic-bezier(0.65, 0, 0.35, 1); /* things moving across the screen */
  --motion-cinema: 1200ms; /* one hero moment per page at most */
  --stagger: 60ms; /* between sibling reveals, max 5 siblings */
}
```

## Rules

- Press/hover/focus feedback: `--motion-fast`, never longer.
- Reveals use `--reveal-distance` (10 px) and fade; no scale-bounce, no overshoot.
- One `--motion-cinema` moment per page, if adopted. Everything else is fast/base/slow.
- Scroll-linked motion uses `linear` easing (progress is the easing).
- All motion off or reduced under `prefers-reduced-motion: reduce`; essential state changes keep a plain instant change.
- Never animate `width`, `height`, `top`, `left`; use `transform` and `opacity` (see `motion-performance-budget`). Documented exception: a scroll-driven `clip-path` wipe.

## Verify

`grep -rn "cubic-bezier\|transition:" src` returns only token use or documented exceptions (today it will list existing literals; migrate them only as a deliberate change); reduced-motion pass in Playwright; `premium-polish-review`.
