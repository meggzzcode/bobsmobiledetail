# Performance pass: public pages (home, /our-work/, /request-quote/)

One evidence-driven pass on mobile Lighthouse for the static site. Target: home LCP of 2.5 s or less.

**Result: home LCP 4.5 s -> 2.85 s (median of 5), performance score 79 -> 95, FCP 2.82 s -> 1.06 s. The 2.5 s target
is NOT reached on the home page** (it is reached on /our-work/ at 2.41 s and /request-quote/ at 1.65 s). The remaining
gap and the concrete next action are in "Remaining bottleneck" below.

## How it was measured

- Lighthouse 12.8.2, mobile preset, simulated throttling (1.6 Mbps, 150 ms RTT, 4x CPU), performance category only,
  one fresh Chrome per run, 5 runs per page and build. Median / min / max reported.
- The build was served by a small static server with brotli (level 5) for html/js/css and a long cache lifetime (an
  uncompressed server reports a misleading ~7 s). Same server, same flags, same machine for before and after.
- "Before" is commit `d3a2dad` (`community-scheduling`); "after" is this branch's `npm run build:static` output.
- Raw compact reports: `docs/performance-reports/` (`before-*`, `after-*`, `summary.json`; 31 files, about 0.5 MB).

## Profile (what the evidence said)

| Question                                | Finding                                                                                                                                                                                                                                                                                                                                                         |
| --------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| LCP element                             | The hero photo: `div.hero-settle > figure > img` (`/demo-assets/hero-foam-suv-800w.webp`, 140,382 B, 800x1000 WebP, shown 412x330 CSS px on a 412 px phone).                                                                                                                                                                                                    |
| Right size?                             | Yes. At 412 CSS px x 1.75 DPR the browser needs 721 px, so the 800w candidate is correct. `sizes` (`(min-width: 1024px) 55vw, 100vw`) matches the real layout, and the `<link rel=preload as=image>` carries the same `imagesrcset`/`imagesizes`/`fetchpriority=high`, so the preload and the `<img>` pick the same file.                                       |
| Discovery                               | The request is discoverable in the HTML, `fetchpriority=high`, not lazy ("LCP discovery" audit: all three checks pass). Load delay is about 0.                                                                                                                                                                                                                  |
| Hidden by motion?                       | No. `HeroSettle` only animates `transform` (1.015 -> 1); it never sets opacity. `Reveal` hides only below-the-fold blocks after hydration. Render delay is about 0.                                                                                                                                                                                             |
| Phases, real (unthrottled)              | TTFB 5 ms, load delay 10 ms, load duration 12 ms, render delay 75 ms. Not the bottleneck.                                                                                                                                                                                                                                                                       |
| Phases, simulated (what the score uses) | HTML done at 0.60 s; hero request starts at 0.60 s (no delay); hero download ends at 4.06 s (optimistic) / 5.11 s (pessimistic) before, 2.25 s / 3.30 s after. The whole gap is **download duration**: the photo shares one 1.6 Mbps link with everything else the page fetched in its first moments.                                                           |
| Why the sim charges so much             | Lighthouse takes every request that finished before the _observed_ LCP (about 0.12 s on localhost) and replays them over the slow link. Before this pass that was ~600 KB: 20 JS files (638 KB raw, 196 KB brotli), 3 fonts, the logo and 5 lazy photos, plus the 140 KB hero. High-priority scripts also count as render-blocking, which is why FCP was 2.8 s. |
| Render-blocking CSS                     | One stylesheet, 125 KB raw / 19 KB brotli. On its own it costs about 0.3 s of simulated time and is not the bottleneck (FCP is 1.06 s once scripts stop competing). Left alone: splitting it needs a toolchain change.                                                                                                                                          |
| Fonts                                   | `font-display: swap` (fontsource default), only Inter 400 and Barlow Condensed 700 preloaded. Inter 600 is found through the CSS; no font blocks text. Already as asked.                                                                                                                                                                                        |
| Third parties                           | None on the home page. Turnstile is loaded only by the quote flow after hydration (0 references to `challenges.cloudflare.com` in `index.html`).                                                                                                                                                                                                                |
| JS parsed before first paint            | 20 files / 638 KB raw / 196 KB brotli, including `zod` (86 KB), the whole manager UI helper module and 25 KB of content-shape code. Public pages never needed zod or manager code.                                                                                                                                                                              |

### Home JS bundle composition (raw bytes, from source maps)

| Package or module                                                      |                       Before |                        After |
| ---------------------------------------------------------------------- | ---------------------------: | ---------------------------: |
| react-dom                                                              |                        178 K |                        178 K |
| zod                                                                    |                         86 K |                            0 |
| @tanstack/router-core                                                  |                         59 K |                         59 K |
| src/components/site (header, blocks, photo ...)                        |                         28 K |                         28 K |
| tailwind-merge                                                         |                         27 K |                         27 K |
| scripts/content-shapes.mjs (content defaults)                          |                         26 K |                         26 K |
| @tanstack/query-core                                                   |                         25 K |                         25 K |
| seroval                                                                |                         24 K |                         24 K |
| src/components/manager + features/manager + shared/outbound            |                   about 15 K |                            0 |
| everything else (radix dialog/accordion, lucide, pricing, content ...) |                  about 170 K |                  about 164 K |
| **Total (20 files)**                                                   | **638 K raw / 196 K brotli** | **531 K raw / 166 K brotli** |

## What was changed

1. **Public pages no longer load zod or manager code** (bundle -107 KB raw, -30 KB brotli). The router keeps each
   route's `head()` / `validateSearch` in the main chunk, so three tiny imports were dragging large modules in:
   - `managerHead` moved from `components/manager/ui.tsx` to `components/manager/head.ts` (13 manager routes now import it from there).
   - `todayInGeorgia`/`GEORGIA_TZ` moved to `shared/georgia-date.ts`; `PARTNER_CODE_RE`/`cleanPartnerRef` moved to `shared/partner-code.ts`.
     `shared/inquiry.ts` and `features/inquiry/submit.ts` re-export them, so the Worker and every existing import are unchanged.
     `content/index.ts`, `shared/community-paths.ts` and `routes/request-quote.tsx` import the dependency-free versions.
   - Effect on its own: FCP 2.82 -> 2.60 s, LCP 4.50 -> 4.20 s, score 79 -> 82.
2. **Hydration starts after the hero photo has painted** (`scripts/lib/defer-hydration.mjs`, called from
   `scripts/finalize-static.mjs`; covered by `src/test/defer-hydration.test.ts`). The prerendered page is complete
   HTML, so the React bundle only adds interactivity. The transform removes the 20 `modulepreload` links and the
   `<script type=module async>` from public pages and replaces them with a 1 KB inline loader that, after the image with
   `fetchpriority=high` has loaded and painted (or after `load` on pages with no such image), adds the same
   modulepreload links in one parallel batch and then the same entry script. Failsafes: first pointer/key/touch/scroll
   starts it immediately, and a 4 s timer starts it regardless. Manager pages are untouched. `DEFER_HYDRATION=0` at build
   time switches it off. Nothing else about the HTML changes.
   - Effect: FCP 2.60 -> 1.06 s, LCP 4.20 -> 2.85 s, score 82 -> 95, TBT unchanged (about 30 ms).
   - Trade-off: the header menu and contact dialog become interactive about 0.1 s later on a fast connection, and after the
     hero download on a slow one (the page works as plain HTML and links navigate before that; the first tap, scroll or key press starts loading
     immediately). Verified in Chromium at 390 px: after load the page hydrates in about 0.2 s and the menu opens with no console errors, on `/`, `/our-work/` and `/request-quote/`.

No visual, content, photo or accessibility change. Screenshots at 390 and 1440 px (full page, reduced motion, before vs after, home,
/our-work/, /request-quote/): **0 differing pixels out of 0.86 to 8.1 million in each of the six pairs**. axe (wcag2a/2aa/21a/21aa/22aa + best-practice,
390 and 1440 px, six public pages): 0 violations.

## Before / after (median [min - max] of 5 runs, mobile, simulated throttling)

| Page                | Metric |                Before |                     After |
| ------------------- | ------ | --------------------: | ------------------------: |
| **/**               | LCP    | 4501 ms [4501 - 4576] | **2851 ms [2409 - 2925]** |
|                     | FCP    | 2820 ms [2818 - 2851] |      1055 ms [909 - 1275] |
|                     | TBT    |       36 ms [31 - 65] |            34 ms [7 - 65] |
|                     | CLS    |             0 [0 - 0] |                 0 [0 - 0] |
|                     | Score  |          79 [78 - 79] |              95 [95 - 97] |
| **/our-work/**      | LCP    | 3901 ms [3601 - 4277] | **2407 ms [2025 - 3150]** |
|                     | FCP    | 2978 ms [2971 - 3076] |     1354 ms [1350 - 1440] |
|                     | TBT    |       34 ms [33 - 46] |             7 ms [1 - 27] |
|                     | Score  |          82 [80 - 84] |              98 [93 - 99] |
| **/request-quote/** | LCP    | 3447 ms [3425 - 3461] | **1652 ms [1651 - 1740]** |
|                     | FCP    | 3128 ms [3076 - 3161] |     1052 ms [1051 - 1140] |
|                     | TBT    |       33 ms [27 - 71] |            49 ms [9 - 64] |
|                     | Score  |          85 [85 - 85] |           100 [100 - 100] |

LCP phases on home, simulated (optimistic / pessimistic estimate, one representative run each):

| Phase                                               |                           Before |                            After |
| --------------------------------------------------- | -------------------------------: | -------------------------------: |
| Time to first byte (HTML done)                      |                           0.60 s |                           0.60 s |
| Resource load delay (request start minus HTML done) |                                0 |                                0 |
| Resource load duration (hero 140 KB)                |                  3.45 s / 4.50 s |                  1.65 s / 2.70 s |
| Element render delay                                |                          about 0 |                          about 0 |
| LCP estimate                                        | 4.06 s / 5.11 s (reported 4.5 s) | 2.25 s / 3.30 s (reported 2.8 s) |

Home weight before the hero starts competing for the link: JS 196 KB brotli before, 166 KB after and started only after the photo paints; CSS 19 KB; HTML 8 KB.

## Everything tried, with the measured effect

| Attempt                                                                                           | Measured (median, home)                                                                                                                   | Kept?                                             |
| ------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------- |
| Remove zod/manager/content-shape imports from the public graph                                    | LCP 4.50 -> 4.20 s, FCP 2.82 -> 2.60 s (5 runs)                                                                                           | yes                                               |
| `fetchpriority=low` on all modulepreloads and the entry script                                    | FCP 2.60 -> 1.13 s but LCP 4.20 s (3 runs): the scripts were still fetched before the photo painted                                       | no                                                |
| Drop `modulepreload`, entry script low priority                                                   | LCP 3.31 s [2.93 - 3.38], FCP 1.06 s (3 runs): helps only by chance of timing and slows real hydration through a 3-level import waterfall | no                                                |
| Hydrate after the hero paints (shipped, `defer-hydration`)                                        | LCP 4.20 -> 2.85 s, FCP -> 1.06 s, score 95 (5 runs)                                                                                      | yes                                               |
| Remove JS entirely (floor check)                                                                  | LCP 2.85 s, FCP 1.05 s                                                                                                                    | n/a                                               |
| Defer + remove all lazy photos (floor check)                                                      | LCP 2.40 s [2.33 - 2.41] (5 runs)                                                                                                         | n/a (not a real option)                           |
| Defer + lazy photos removed + a 5:4 mobile crop of the hero (93 KB instead of 140 KB)             | LCP 2.11 s (5 runs)                                                                                                                       | n/a (floor check)                                 |
| Defer + the 5:4 mobile hero crop only (lazy photos still load)                                    | LCP 2.55 s [1.88 - 2.63] (5 runs)                                                                                                         | no (needs pipeline work, still just above target) |
| `content-visibility: auto` on the five below-the-fold home sections, tried at two intrinsic sizes | LCP 2.85 s -> 2.85 s / 2.78 s; Chromium still requested all five lazy photos at load                                                      | no (reverted, no benefit)                         |
| JS diet beyond the above (query-core 25 KB, radix dialog/sheet 42 KB, content-shapes 26 KB)       | not attempted: with hydration deferred, script size no longer affects LCP/FCP, only real hydration time                                   | no                                                |

## Remaining bottleneck

LCP 2.85 s versus 2.5 s. With scripts out of the way, the only thing left on the home page is **bytes on the slow
link before the photo finishes**: the 140 KB hero (about 1.1 Mbit, 0.7 s of pure transfer at 1.6 Mbps), 19 KB CSS and
three 24 KB fonts that are all in the render path (optimistic estimate 2.25 s), plus the logo (30 KB) and the three service
thumbnails (34 + 33 + 28 KB) that Chrome fetches in its first frames because they are within its lazy-load distance (these
bring the pessimistic estimate to 3.30 s). Lighthouse reports the average of the two.

## Recommended next action

1. **Mobile-cropped hero variant** (about -47 KB, measured LCP about -0.3 s). On phones the hero is shown in a 5:4 frame
   cropped from a 4:5 portrait file, so 36% of the bytes are never seen. Have the media pipeline (`scripts/make-image-variants.py`
   and `scripts/process-uploads.py`) write a 5:4, 30%-focus crop for the image used as `heroImage`, record it in
   `image-variants.json`, and let `Photo` render a `<picture><source media="(max-width: 639px)">` plus a second
   `media`-scoped preload. It was not done here because both pipelines rebuild the manifest from disk and have their own tests,
   and the change belongs to the media workflow, not to a performance pass. Expect about 2.5 s on its own and about 2.1 s together with item 2.
2. **Make the service and gallery thumbnails smaller at the source** (they are 297 px wide for a 104 px slot) or give them
   `loading="lazy"` plus a markup layout that keeps them farther from the first screen. Removing their early fetch is worth about 0.45 s in the simulation.
3. On hosting: serve brotli, HTTP/2 or 3 and long-lived immutable caching for `/assets/*` (Cloudflare Pages does by default), and add `Cache-Control` for
   `/uploads/*` and `/demo-assets/*`.

## What this does not prove

The numbers above are Lighthouse **simulated throttling on a local brotli server**. They are a repeatable relative measure, not a
prediction of Cloudflare Pages: real edge latency, HTTP/2 priorities, TLS, caching and a real phone's CPU are not verified, and
simulated LCP is an estimate built from a fast local trace (the exact request timing varies a little from run to run, hence the min-max ranges).
Re-measure with PageSpeed Insights / field data once the site is hosted.

## Verification

`npx tsc --noEmit`, eslint (0 errors; the existing react-refresh warnings only), prettier, full `vitest` (67 files, all passing, 3 new tests),
`npm run build:static`, `npm run check:public-output`, axe (0 violations), 390/1440 px pixel diff (0 pixels).

## Final-cycle measurement (merged release candidate, local, Lighthouse simulated mobile, median of 5)

Same server (brotli level 5) and flags as above. Interactive pages (`/request-quote/`, `/community/*`) hydrate immediately
(deferral removed after it lost first taps), so the quote page no longer has the deferral benefit.

| Page              | LCP                                | FCP    | TBT   | CLS | Score | Target 2.5 s |
| ----------------- | ---------------------------------- | ------ | ----- | --- | ----- | ------------ |
| `/`               | 2.78 s (2.63 to 3.23)              | 1.13 s | 4 ms  | 0   | 96    | **not met**  |
| `/our-work/`      | 2.18 s (2.03 to 4.21; one outlier) | 1.35 s | 2 ms  | 0   | 99    | met          |
| `/request-quote/` | 3.28 s (3.27 to 3.38)              | 3.04 s | 10 ms | 0   | 87    | **not met**  |

Disposition (not waived):

- Home: 0.28 s over. The remaining bytes are the hero photo, three fonts and early thumbnails. Straightforward next steps
  (each needs the media pipeline or CDN settings, so they are not done in this cycle): a mobile-cropped hero variant
  (about -0.3 s), smaller service/gallery thumbnails (about -0.45 s), cache and compression headers for `/uploads/*` and
  `/demo-assets/*`. Re-measure with PageSpeed Insights on the hosted site before spending effort.
- Quote page: the lab number is a deliberate trade for reliable first taps on a transactional form (requirement:
  immediate hydration). FCP is 3.0 s on the simulated 1.6 Mbps link because CSS, fonts and the application scripts share
  the link; the page is text and controls, so the LCP element is text. Hosted measurement decides whether anything more is
  worth doing.
- Real Cloudflare latency, HTTP/2 priorities and a real phone CPU are unverified.
