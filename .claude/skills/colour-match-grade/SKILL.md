---
name: colour-match-grade
description: Give all of Bob's photos and clips one consistent, honest look (white balance, exposure, gentle contrast, shared framing) so the site reads as one brand without faking results. Use on every new batch of media.
---

# colour-match-grade

Consistency is the cheapest premium signal and the hardest thing for a template to fake: one grade, one crop ratio, one background logic.

## Look target

Clean and warm, matching the palette (#F7F8F6, #F6F3EC, #172125, #085A63). Slightly cool-neutral whites (paint reads true), natural saturation, shadows lifted a little, no teal-orange cinema grade, no HDR crunch, no vignette.

## Steps

1. Neutralise white balance on a neutral (white panel, tyre sidewall, concrete) per shoot.
2. Match exposure across the set (histogram median similar; no clipped paint highlights).
3. One gentle contrast curve. Ceiling: +10% contrast, +5% saturation.
4. Same aspect ratios per slot (hero 3:2, card 4:3, portrait 4:5). Decide the crop before the grade.
5. Apply to video with ffmpeg so clips match the stills:
   ```
   ffmpeg -i in.mp4 -vf "eq=contrast=1.06:saturation=1.04" graded.mp4
   ```
   (starting values within the ceilings above; judge by eye on real frames. Do this on the stabilised master BEFORE the scrub encode, or re-add the `-g`/`-keyint_min` flags from `raw-footage-to-scrub-clip` and re-run the ffprobe keyframe check).
6. Keep a before/after check: grade must never make a result look better than it was. The honesty rules in `footage-honesty-and-captions` win. Check: view graded and ungraded side by side with the paint defects still visible.

## Art direction checklist (add to creative-quality reviews)

- Same subject distance and height across a set.
- Backgrounds tidy and non-distracting; no clutter or other people's property.
- Light direction consistent (shade or golden hour; avoid noon glare).
- One hero image that works at 390 px wide as well as 1280.

## Verify

Contact sheet of every public photo on one page at the real sizes: do they look like one shoot? Run `creative-quality` on the sheet.
