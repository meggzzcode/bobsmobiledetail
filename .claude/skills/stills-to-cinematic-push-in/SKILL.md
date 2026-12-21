---
name: stills-to-cinematic-push-in
description: Give real photos a slow camera push, pan or crossfade (Ken Burns) with CSS first and ffmpeg/Editly only when a clip is needed. Use when there is no footage yet but the page still needs depth. Non-AI.
---

# stills-to-cinematic-push-in

Real photos only (or labelled samples). Motion must not imply content that is not there.

## Preference order

1. **CSS only** (default, no weight): `transform: scale()` on a wrapper driven by a scroll-driven animation (`animation-timeline: view()`, inside `prefers-reduced-motion: no-preference` and `@supports`). See `css-premium-effects`. Zoom range 1.00 to 1.08; larger looks like a slideshow cliché.
2. **Crossfade pair** of two stills with the same framing (see `ScrubStory.tsx`).
3. **Rendered clip** only if a video element is truly needed:
   ```
   ffmpeg -loop 1 -i photo.webp -vf "scale=2560:1440:force_original_aspect_ratio=increase,crop=2560:1440,zoompan=z='min(zoom+0.0009,1.08)':d=96:x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':s=1280x720:fps=24" -t 4 -an -c:v libx264 -g 2 -crf 26 -pix_fmt yuv420p push.mp4
   ```
   (ran and checked for distortion: crop to 16:9 first, or the image is squashed; `-g 2` keeps it scrub-friendly; the zoom reaches about 1.08 in 4 s). Multi-photo sequences with crossfades: Editly (MIT), config-driven, local only.

## Source size rule

Never upscale a small photo to fake resolution. Bob's current uploads are 230 to 370 px wide: below about 1000 px wide, do not push in, do not full-bleed. Use them small, in a card, or wait for the originals. Real-ESRGAN-style upscaling invents texture; last resort, must be labelled, never on before/after or review imagery.

## Rules

- One slow move per scene (4 to 8 s of scroll feel). No bounce, no overshoot.
- Keep the subject (the paint, the wheel, the reflection) inside the safe frame through the whole move.
- Reduced motion: static framing, no zoom.
- Weight: same caps as `raw-footage-to-scrub-clip`. CSS option costs nothing; prefer it.

## Verify

Frames at the start, middle and end of the move on a phone and a desktop viewport; subject never clipped; no blur from scaling; reduced-motion shows the plain still.
