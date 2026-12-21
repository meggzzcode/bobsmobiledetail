---
name: raw-footage-to-scrub-clip
description: Turn Bob's raw phone footage into a stabilised, scroll-scrub-ready clip, poster and phone variant with ffmpeg (vid.stab). Use when real footage arrives and before wiring it into a scrub section. Non-AI.
---

# raw-footage-to-scrub-clip

A local build step. Run outside the site build; commit only the outputs. Pairs with `scroll-scrubbed-media` (how it plays) and `motion-performance-budget` (does it fit).

## Before you start

- Footage is Bob's own. Record it in the provenance file (`docs/asset-register.md`, see `footage-honesty-and-captions`).
- Pick 3 to 6 seconds of one continuous, purposeful move (foam, rinse, wipe, reveal). Shorter is better; a scrub clip is not a film.
- Never crop in on a customer plate, face, house number or street sign. Blur (for example `-vf "boxblur=enable='between(t,0,4)':..."` on a cropped region, or crop it out) or cut.

## Recipe (tested on a synthetic clip; sizes below are NOT representative, measure real footage)

1. Stabilise (needs an ffmpeg build with `vidstab`; GPL build, so run locally, never ship the binary):
   ```
   ffmpeg -i raw.mp4 -vf vidstabdetect=shakiness=5:result=t.trf -f null -
   ffmpeg -i raw.mp4 -vf vidstabtransform=input=t.trf:smoothing=15,unsharp=5:5:0.8 stab.mp4
   ```
   If the result crops too hard or warps, lower `smoothing` or skip stabilising and pick a steadier take.
2. Grade first (step 6 below) on `stab.mp4`, then encode. Grading after the encode re-encodes with default settings and destroys the keyframe layout (measured: 1 of 120 packets left a keyframe).
3. Desktop scrub encode (dense keyframes make seeking cheap, `-an` drops audio):
   ```
   ffmpeg -i stab.mp4 -an -vf "scale=1280:-2,fps=24" -c:v libx264 -preset slow -crf 26 -g 2 -keyint_min 2 -sc_threshold 0 -pix_fmt yuv420p -movflags +faststart scrub-d.mp4
   ```
4. Phone encode (smaller, all-intra):
   ```
   ffmpeg -i stab.mp4 -an -vf "scale=720:-2,fps=24" -c:v libx264 -preset slow -crf 28 -g 1 -pix_fmt yuv420p -movflags +faststart scrub-m.mp4
   ```
5. Poster (this is the LCP image and the no-JS view):
   ```
   ffmpeg -ss 0 -i stab.mp4 -frames:v 1 -vf scale=1280:-2 -c:v libwebp -quality 70 poster.webp
   ```
6. Colour: apply `colour-match-grade` to `stab.mp4` BEFORE steps 3 and 4 so the clip matches the site's photos. Pick the poster frame deliberately (not blindly frame 0, which may be mid-motion); make a phone-width poster too (`scale=720:-2`).

## Caps (ours; change only with measurement)

Desktop clip about 1.5 MB, phone clip under 1 MB (same as `scroll-scrubbed-media`), poster 80 KB. Over the cap: shorten, lower fps to 20, raise CRF by 2, drop resolution. Exceeding a cap needs the owner-approved amount per `motion-performance-budget`.

## Output

`public/uploads/<name>-scrub-d.mp4`, `-m.mp4`, `-poster.webp`; add to `media.json` `approvedUploads`; add the row in `docs/asset-register.md`. Never commit raw footage or `.trf` files.

## Verify

`ffprobe` each output (duration, resolution, keyframe interval, no audio track). Then run the verify list in `scroll-scrubbed-media`. Say plainly if only synthetic or sample footage was tested.
