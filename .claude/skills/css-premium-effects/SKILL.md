---
name: css-premium-effects
description: Library of CSS-only premium effects (paint-reflection sweep, scroll-driven wipe, depth parallax, glass panel, animated gradient, view transitions) with the fallback and reduced-motion wrapper each needs. Use before reaching for JavaScript or a library.
---

# css-premium-effects

Order of preference for any effect: CSS > a few lines of JS > tiny library > nothing. Every effect below is decorative: the page must be complete without it.

## Required wrapper

```css
@media (prefers-reduced-motion: no-preference) {
  @supports (animation-timeline: view()) {
    /* effect here */
  }
}
```

Unsupported browsers and reduced-motion users get the static state. Use a named `view-timeline: --x block` with `view-timeline-inset: 0px 0px` when timing feels offset, and `animation-fill-mode: forwards/both` for fade-outs. Existing examples: `src/styles.css` scrub block, `BeforeAfter` sweep.

## Effects (ranked; first two are worth shipping)

1. **Paint-reflection sweep.** A diagonal highlight crosses a photo once as it enters view: a pseudo-element with `linear-gradient(105deg, transparent 40%, rgb(255 255 255 / .35) 50%, transparent 60%)`, translated across via scroll-driven animation. Once, not looping. Only on real or labelled-sample vehicle photos.
2. **Scroll-driven before/after wipe.** `clip-path: inset(0 X% 0 0)` driven by `view()`; the slider stays as the accessible control. `clip-path` is a paint property, a documented exception to "transform/opacity only"; keep it to one element.
3. **Depth parallax.** Two to three layers, max 24 px of translate, only on photos at least 1000 px wide. None on small uploads.
4. **Glass panel** (one per page at most; glassmorphism everywhere is a slop tell). `backdrop-filter: blur(12px)` with an opaque fallback inside `@supports (backdrop-filter: blur(1px))`. Check text contrast on the worst-case background, in `contrast.test.ts` terms.
5. **Animated gradient.** `@property --angle` plus a slow conic or linear gradient; very low contrast, behind content only. Verify `@property` support on caniuse before use (not verified here).
6. **View transitions** for page crossfade (cross-document `@view-transition { navigation: auto }` is supported in some browsers only; others simply get no transition): only if the site stays static-prerendered and focus handling is verified.

## Do not

Cursor followers, tilt on mobile, looping shimmer, anything that moves while the visitor is reading body text, scroll-jacking, effects over text that lower contrast.

## Verify

Rendered frames with the effect on, off (`prefers-reduced-motion: reduce`) and in a browser without support; `motion-performance-budget` numbers; axe 0 violations; `premium-polish-review`.
