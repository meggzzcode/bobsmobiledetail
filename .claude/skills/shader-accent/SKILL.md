---
name: shader-accent
description: Decide whether and how to add ONE small WebGL shader accent (water-bead, soft grain-gradient, paint-flow) using Paper Shaders or OGL, lazy loaded with a still fallback. Default answer is no; use only when CSS cannot do it and the owner wants the wow.
---

# shader-accent

Research basis (read by subagents, not installed, versions unverified): Paper Shaders (Apache-2.0, pin an exact 0.0.x), OGL (public domain, about 8 to 29 KB). Avoid three.js/react-three-fiber, PixiJS, Lottie, Spline (weight, watermark or licence). Rive, Theatre.js, Magic UI, Aceternity: reference only.

## Gate (all must be yes)

1. CSS (`css-premium-effects`) cannot achieve it.
2. It is decorative and sits behind or beside content, never inside text.
3. The owner approved adding a dependency.
4. A static poster (PNG/WebP, under 40 KB) looks finished on its own.

## Rules

- One canvas per page, maximum. Not above the first screen on phones.
- Dynamic `import()` after `load` and idle, only when reduced motion is off, `saveData` is off, and the element is near the viewport; pause when off-screen (IntersectionObserver) and when the tab is hidden.
- Cap devicePixelRatio at 1.5 and frame rate at 30. One-time probe: if the median frame time over the first 30 frames is above 24 ms, stop the shader and show the poster.
- Pin the exact package version; record its licence (read at adoption) in `docs/COSTS.md` or `docs/asset-register.md` (a new third-party doc only with the owner's approval); check bundle size delta (inside the 30 KB motion budget in `motion-performance-budget`, lazy chunk included).
- Colours from the palette only. Slow, low contrast, low amplitude.
- Teardown: cancel the animation frame, remove listeners, dispose GL resources on unmount.
- Failure (no WebGL, context lost): the poster stays, no layout shift.

## Verify

Playwright with WebGL blocked (poster shows), reduced motion (no canvas request), throttled CPU (no INP regression), `motion-performance-budget`, rendered frames reviewed by `premium-polish-review`. If a Lighthouse or CWV regression appears, remove the shader.
