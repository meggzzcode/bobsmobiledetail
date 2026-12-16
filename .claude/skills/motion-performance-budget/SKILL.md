---
name: motion-performance-budget
description: Hold every animated or media-heavy change to a measurable performance and stability budget (LCP, CLS, INP, weight, JavaScript). Use after any motion, video, parallax or large-image change and before calling it done.
---

# motion-performance-budget

Extends `frontend-performance-reliability` for motion.

## Budget (ours; change only with measurement)

- **LCP** at or under 2.5 s on throttled mobile; the LCP element is a plain image, never behind an animation, never lazy-loaded, never hidden until JS runs.
- **CLS** 0: reserve space (width/height or aspect-ratio) for every image, video and canvas; never animate layout properties (`width`, `height`, `top`, `margin`).
- **Animate only `transform`, `opacity`** (and `clip-path`/CSS variables via `@property` when measured). Use `will-change` sparingly and remove it after the animation.
- **INP** stays good: no long tasks from scroll handlers; use IntersectionObserver or CSS timelines, passive listeners, `requestAnimationFrame` with early exit.
- **Weight:** motion JavaScript under about 30 KB gzip in total; media per scene per `scroll-scrubbed-media`; total home page transfer must not grow by more than the owner-approved amount. Lazy-load below-the-fold media.
- **First tap:** the menu and quote button work before hydration (see `menu-first-tap` e2e); no animation may delay them.
- **Fallbacks:** `@supports` for scroll timelines, `prefers-reduced-motion` final state shown immediately, no-JS content visible.

## Measure (local, labelled)

Build the demo, serve it, and with Playwright + CDP: Slow 4G + 4x CPU throttle, record LCP/CLS (PerformanceObserver), request list and transfer size before and after; run twice, report both. Repeat at 390 and 1280. Never claim hosted or real-device numbers.

## Fail

Any budget miss: root cause, cheaper technique, retest; max two cycles, then drop the effect.
