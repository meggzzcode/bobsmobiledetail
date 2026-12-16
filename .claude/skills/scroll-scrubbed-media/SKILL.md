---
name: scroll-scrubbed-media
description: Build scroll-scrubbed video or image-sequence sections (a camera-move feel as the visitor scrolls) from real footage or photos, with a still fallback and strict weight caps. Use for any "cinematic scroll" or Higgsfield-style effect. Non-AI only.
---

# scroll-scrubbed-media

Source ideas: the non-AI scrub engine pattern in oso95/scroll-world (MIT, read, not copied), and the guardrails of MustBeSimo/web-design-studio (MIT). Neither is installed; write our own small module.

## Inputs

Real footage Bob filmed or real approved photos only. Never AI-generated clips as proof of his work. Illustrative sample media stays labelled.

## Pattern

- **Still first.** The poster is a normal `<img>` with width/height, in the document, and it is the LCP image. The section is a complete composition with the still alone.
- **Enhance after load.** On `requestIdleCallback`/after `load`, and only if the connection is not `saveData`/slow and reduced motion is off, fetch the clip (or frames) and drive it from scroll.
- **Video scrub:** set `video.currentTime` toward a target derived from scroll progress with easing (about 0.15-0.2), skip seeks while a seek is pending, and use a dense-keyframe or all-intra H.264/AV1 encode so seeking is cheap. Mute, `playsInline`, `preload="none"` until needed.
- **Frame sequence alternative:** about 40-60 WebP frames at 800-1000 px drawn to a `<canvas>`; fewer frames for phones.
- **Separate, smaller phone asset.** Prime iOS playback on first touch if needed.
- **Failure leaves the still.** Any error, timeout or unsupported codec: the still stays, nothing breaks, no layout shift.
- **Reduced motion:** load no video, show the still (or cross-dissolve two stills once).
- **No JavaScript:** the still and the copy are all there is, and that must look finished.

## Weight caps (ours; change only with measurement)

One scene: about 1.5 MB desktop, under 1 MB phone, loaded after first paint. No scrub scene above the first screen on phones unless its poster is the LCP image and the clip loads afterward.

## Tooling

ffmpeg for extraction and compression is a local build step, run outside the site build, with outputs committed as static assets under `public/uploads/` (owner footage must be listed in `media.json` `approvedUploads`).

## Verify

Playwright at 390 and 1280 wide: scroll forward and back, resize, reduced motion (still shown, no video request), JavaScript disabled, failed clip (route-abort the video request: still remains), first-load weight and request list, LCP/CLS via `motion-performance-budget`, keyboard order unchanged, axe 0 violations.
