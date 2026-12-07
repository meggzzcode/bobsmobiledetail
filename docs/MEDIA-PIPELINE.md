# Media pipeline (photos and videos): final design

Technical reference. The owner never runs anything: he uploads ordinary iPhone photos and videos in Pages CMS. The
site must be safe at EVERY moment, including the moment between his upload and the cleanup finishing.

## The one rule

> A file under `public/uploads` is published only if it IS the processor's output, byte for byte.

Everything else (raw originals, replaced files, `.heic`/`.mov` waiting for conversion, rejected or unsupported files,
stray files) is **withheld**: it never reaches the built site. This is enforced by the **publish gate** at build time,
so it does not depend on when (or whether) the GitHub Action runs.

## Publication sequence

```
Bob (iPhone)        Pages CMS            GitHub (deploy branch)        Action (process-media)      Cloudflare Workers Builds
    |  upload IMG.HEIC  |                        |                             |                           |
    |------------------>|  commit original       |                             |                           |
    |                   |----------------------->| C1 (raw original)           |                           |
    |                   |                        |--push event---------------->| start (queued, 1 at a time)
    |                   |                        |--push event-------------------------------------------->| build #1
    |                   |                        |                             |                           |  publish-gate: C1's file is
    |                   |                        |                             |                           |  PENDING -> not in the output.
    |                   |                        |                             |                           |  Site live WITHOUT the photo
    |                   |                        |                             |                           |  (placeholder / last good).
    |                   |                        |<-- C2 "Process uploaded media [skip media]" (bot push)    |
    |                   |                        |    processed file + variants + manifests                  |
    |                   |                        |--push event (GitHub App webhook, UNVERIFIED)------------>| build #2
    |                   |                        |                             |                           |  gate: file == processor output
    |                   |                        |                             |                           |  -> PUBLISHABLE -> shipped.
```

If the bot's push does not start build #2 (see "Does the bot's push start a build?"), the site is still correct (it
simply shows no new photo yet) until the next push of any kind. Nothing unsafe is ever shown.

## Pieces

| Piece                                  | What it does                                                                                                                                                                                                                    |
| -------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `scripts/media-limits.json`            | ONE place for every numeric limit (below). Read by the processor, the gate and the scan.                                                                                                                                        |
| `scripts/process-uploads.py`           | Processor (Python, Pillow, `pillow-heif`, ffmpeg). Idempotent. `--root`, `--limits`, `--check` (dry run), `--baseline` (one-off), `--list-unreferenced` (report only).                                                          |
| `scripts/commit-media.sh`              | Runs the processor, commits only if something changed, pushes with bounded retry. Used by the workflow; tested against local git repositories.                                                                                  |
| `.github/workflows/process-media.yml`  | Triggers the script (see "Workflow reliability").                                                                                                                                                                               |
| `scripts/publish-gate.mjs`             | Start of every build: classifies uploads and writes the GITIGNORED `src/lib/media-publishable.generated.json`. `--filter <dir>` also deletes non-publishable files from a build output.                                         |
| `scripts/finalize-static.mjs`          | After `vite build`: re-runs the gate, removes withheld files from `.output/public/uploads`, then runs the media scan. A leak that survives the filter fails the build (internal error). Bad uploads never fail it.              |
| `scripts/scan-public-output.mjs`       | `npm run check:public-output`: also fails on any EXIF/GPS/XMP in JPEG/PNG/WebP, any GPS tag in MP4, any `uploads/` file that is not processed output / listed derivative / allowed static file, and any file over its size cap. |
| `src/lib/*.json` (processor manifests) | `media-state.json` (sha256 of every processed file), `image-variants.json`, `video-manifest.json`, `media-report.json` (rejections, plain sentences), `photo-lastgood.json`.                                                    |

Build entry points that run the gate first: `npm run build:static` (gate, `vite build`, finalize), `npm run build:staging`
(`scripts/build-staging.mjs`: gate first), `npm run build` (gate, `vite build`, gate `--filter .output/public` when that
folder exists). Plain `vite build` and `vitest` do not run it (dev and tests).

### Gate contract with site code

`src/lib/media-publishable.generated.json`:
`{ "generatedAt": ISO, "publishable": ["/uploads/a.jpg", ...], "pending": [...], "rejected": [{"path","reason"}] }`.
File absent or `publishable: null` = gate inactive (dev, tests): nothing is hidden. File present with an array = site
code treats ONLY listed paths as publishable. Derivatives (`-NNNw.webp`, `-poster.webp`) are not listed; they ship
because a publishable parent's manifest entry names them. It is gitignored: a local `npm run build:static` leaves it
behind, delete it if a dev server should show everything.

### Classification rules (gate)

- **publishable**: `.jpg .jpeg .png .webp .mp4` whose sha256 equals `media-state.json`, not in the rejection report,
  within the size caps, with every variant file (images) or the poster (videos) on disk.
- **static**: `.svg` and `.ico` are never touched by the processor, so they pass (an SVG containing `<script`,
  `on*=` handlers, `javascript:`, `<foreignObject`, or over 1 MiB is rejected).
- **pending**: present but not the processed output: raw original, replaced file (hash changed), `.heic .heif .mov .m4v
.webm` awaiting conversion, missing derivative. Becomes publishable after the Action commits.
- **rejected**: the processor refused it or it breaks a cap (`reason` is a plain sentence).
- Anything else (dotfiles, unknown extensions, unlisted `-NNNw.webp`) never ships.

## What happens to each file (processor)

Photos (`jpg jpeg png webp heic heif`, any case, any sub-folder):

1. Open (an MPO iPhone file uses its main picture; animated GIF/PNG/WebP are rejected rather than published with
   metadata), apply EXIF orientation, **convert any embedded colour profile (Display P3, Adobe RGB, ...) to sRGB**, then
   strip EVERYTHING (EXIF incl. GPS, XMP, ICC, comments). Unit-tested on JPEG, PNG, WebP: output has no EXIF/GPS/XMP/ICC.
2. Long edge at most 2400 px (never upscaled).
3. Same format and extension (HEIC becomes `.jpg` and `src/content/*.json` references are rewritten). JPEG q86
   progressive, WebP q85, PNG optimized. If the result is over the per-type output cap the processor lowers the quality
   (JPEG 86/80/74/68, WebP 85/78/70/62), then the size (x0.85, x0.7, x0.55, never below 1200 px); if still too big it is
   rejected ("too detailed to shrink").
4. Responsive WebP variants `<name>-<N>w.webp` for N in 480, 800, 1280, 1600 (only if N < width - 100).

Videos (`mp4 mov m4v webm`): H.264 High, yuv420p, AAC 96k, `+faststart`, all metadata (including GPS) dropped, output
always `.mp4` (references rewritten), upright (iPhone rotation matrix applied, so portrait clips come out portrait).
**HDR (HLG/PQ/bt2020, iPhone Dolby Vision clips are normally tagged HLG) is tone-mapped to SDR bt709**: the script probes
`ffmpeg -filters` at run time and uses `zscale`+`tonemap` (hable) if present, else `colorspace`+`eq`, else only re-tags
as bt709; each chain that fails falls through to the next, it never crashes. Output is tagged bt709/yuv420p. Quality
tiers (`scripts/media-limits.json`): CRF 28 at 720p, then CRF 32 at 720p, then CRF 35 at 540p ("short side" 720/540:
landscape height, portrait width); the first tier whose file fits the output cap wins; none fits = rejected. Poster:
`<name>-poster.webp` (max 800 px wide) from the first non-black moment (tries 1 s, then 15/35/50/70/85 % of the clip,
keeps the brightest if all are dark).

Not touched and not published: anything else (see rejection reasons). SVG/ICO pass through.

## Limits (all in `scripts/media-limits.json`)

| Limit                       | Value                            | Why                                                                                                                                     |
| --------------------------- | -------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| Photo source file           | 40 MiB                           | A 12 MP HEIC/JPEG is 2-4 MB; 48 MP ProRAW-class files are 25-75 MB and useless for the web.                                             |
| Photo pixels                | 200 million                      | Decompression-bomb guard (iPhone 48 MP is 48 million).                                                                                  |
| Photo long edge             | 2400 px                          | Sharp on retina at the widest layout.                                                                                                   |
| Photo output cap            | JPEG/WebP 1.5 MiB, PNG 3 MiB     | Measured (below): heavy-noise 12 MP photos come out at 0.24 to 0.53 MB, so 1.5 MiB leaves headroom and still stops a pathological file. |
| Video source file           | 90 MiB                           | GitHub blocks pushed files over 100 MiB (warns over 50 MiB). An iPhone 1080p clip is about 70 to 105 MB per minute: about 50 s fits.    |
| Video duration              | 60 s                             | A gallery clip, not a film; keeps output small. A 60 s 1080p clip may exceed 90 MiB, the reason then says so.                           |
| Video output cap            | 15 MiB                           | Cloudflare static assets allow 25 MiB per file; 15 MiB is a fast mobile download.                                                       |
| Static (svg/ico)            | 1 MiB                            | Logos and icons only.                                                                                                                   |
| Gallery videos on the site  | 2 (enforced in `src/`, not here) | Page weight.                                                                                                                            |
| Cloudflare per-file / count | 25 MiB / 20,000 files (Free)     | Platform limits; the pipeline stays far below both.                                                                                     |

Pages CMS `maxsize` should be set to the same numbers so that a too-big file is refused before it is committed. Whether
Pages CMS can carry a 90 MiB commit through the GitHub API is NOT VERIFIED; the processor limit being higher than the
CMS limit is harmless, the other way round would reject what GitHub accepted.

### Rejection messages (plain sentences in `media-report.json`)

- "This video is too long (75 seconds). Choose a clip under 60 seconds."
- "This video file is too big (120 MB). Choose a shorter clip, or one under 90 MB."
- "This video is too big for the website even after shrinking it. Choose a shorter clip."
- "This photo file is too big (55 MB). Choose a photo under 40 MB."
- "This photo is too detailed to shrink for the website. Choose a different photo."
- "This file type (.pdf) is not supported, so it is not shown on the website. Please upload a JPG, PNG or HEIC photo, or an MP4 or MOV video."
- "Animated pictures are not supported. Please upload a regular photo."
- "This image could not be read (the file may be damaged or not a real photo), so it was left as it is (...)." / the video equivalents.

Rejected files stay in the repository untouched (deleting them would not shrink history either) and are withheld by the
gate. Each rejection records the file's sha so an identical file is not re-judged; a replaced file is judged again.

## Idempotence, repeats, removal

- A file whose hash equals `media-state.json` is never re-encoded. A second run changes nothing; manifests are written
  with sorted keys and only when their text changes, so they are byte-identical across runs and machines.
- **Same photo uploaded twice** (two names, or re-uploaded over itself): encoding is deterministic, so both paths get
  byte-identical files and git stores ONE blob for them. Re-uploading the same original over the same name reprocesses to
  the same bytes, so `git status` is clean and no commit is made. The alternative (sharing derivative files between paths)
  would break the `<name>-<N>w.webp` naming the site relies on and was not chosen; git's content addressing already gives
  the storage benefit.
- **Rapid consecutive uploads**: the processor handles whatever is unprocessed at the moment it runs; two runs back to back
  give the union and never touch an earlier processed file (tested).
- **Removed uploads**: state and manifest entries are dropped and orphaned derivatives are deleted, EXCEPT a derivative that
  some `src/content/*.json` string still references (shared-asset protection). The processor never deletes a source file.
- `python3 scripts/process-uploads.py --list-unreferenced` lists uploads no content file mentions (report only).
  Deleting them is the owner's or the agency's decision.

## Workflow reliability (`.github/workflows/process-media.yml` + `scripts/commit-media.sh`)

- **Triggers**: push to the deploy branch touching `public/uploads/**` or `src/content/**` (a content edit can reference or
  replace media and moves the last-good photo; a no-op run is about a minute), plus `workflow_dispatch`.
- **Loop prevention**: the bot's commit message ends in `[skip media]`, the job also skips when `github.actor` is
  `github-actions[bot]`, and a `GITHUB_TOKEN` push does not start workflows at all. The workflow never triggers itself.
- **Concurrency**: group `process-media`, `cancel-in-progress: false` (never kill a run mid-push). GitHub keeps only the
  newest queued run; harmless, because every run checks out the branch tip (`ref: ${{ github.ref }}`) and processes
  everything unprocessed.
- **Push with bounded retry** (`commit-media.sh`, tested with real git repositories): process, commit only if something
  changed (no empty commits), push. A rejected push (someone pushed first) triggers `git fetch`, `git rebase
origin/<branch>` and a fresh pass of the idempotent processor (so an upload that arrived meanwhile is handled too), then
  push again; up to 4 attempts. A rebase conflict (same file changed on both sides) drops only our own never-pushed commit
  and redoes the work from the new tip. Never force-push, never rewrites published history. After 4 failures the job fails.
- **Failure behaviour**: the job fails visibly (GitHub emails the repository owner; the run summary lists withheld media).
  The site is safe regardless: the gate withholds unprocessed files. Recovery: re-run the workflow (Actions, Run workflow).
- **Least privilege**: `permissions: contents: write` only, no secrets, `actions/checkout@v4`, `actions/setup-python@v5`,
  `pip install "pillow>=10.4" "pillow-heif>=0.18"`, ffmpeg installed from apt if the image lacks it, 30 minute timeout.
- Actions minutes: about 1 to 5 minutes per run, 10 to 20 runs a month is far inside the Free allowance (about 2,000 Linux
  minutes, derived from the $12 included compute; private repositories only).

### Does the bot's push start a build? (UNVERIFIED)

GitHub does not start OTHER WORKFLOWS from events created with `GITHUB_TOKEN`. Cloudflare Workers Builds is not a
workflow: it is a GitHub App listening to push webhooks, and a push made with `GITHUB_TOKEN` is still a push event, so it
normally still fires. This is NOT VERIFIED (neither GitHub's nor Cloudflare's documentation states it).

**Cowork test (do once, after the first real deployment):**

1. Cloudflare dashboard, the Worker, Builds: note the latest build number N.
2. In Pages CMS upload a normal iPhone photo (about 3 MB) to the gallery and save.
3. Expect build N+1 (commit from Pages CMS). In the preview the new photo must be ABSENT (withheld), not broken.
4. Within a few minutes GitHub Actions shows "Process uploaded media" green and a commit "Process uploaded media [skip media]"
   by github-actions[bot].
5. PASS if build N+2 starts for that bot commit and the photo then appears (check `curl -sI` for the image and that `exiftool`
   shows no GPS). FAIL if no N+2 appears within about 5 minutes.

**Fallback if it FAILS (decision):** accept it and rely on the gate. The site stays correct but the new photo is stale
until the next build, which happens on the next push of any kind (Bob's next save in Pages CMS), or immediately when the
agency presses "Retry build" on the latest build in the Cloudflare dashboard (one click, no code). Do NOT add a personal or
fine-grained access token as a dependency of the agency's setup. If the delay is unacceptable later, a Cloudflare deploy
hook called from the workflow is the next step (an agency-owned secret, a separate decision).

We deliberately do not depend on Workers Builds running the processor: its build image has Python 3.14 and pip but ffmpeg
is not documented there, so videos could not be processed, and a build-time commit-back is not possible.

## Failure recovery

| Situation                           | What visitors see                                 | What to do                                                                 |
| ----------------------------------- | ------------------------------------------------- | -------------------------------------------------------------------------- |
| Action late or failed               | New photo absent (placeholder / previous photo)   | Re-run "Process uploaded media" in GitHub Actions.                         |
| Bot push did not start a build      | Same as above, until the next build               | "Retry build" in Cloudflare, or any later push.                            |
| File rejected                       | Not shown; the Manager Website page lists the plain reason     | Owner picks a different file. The rejected file can be deleted in the CMS. |
| Push retries exhausted              | Not shown                                         | Re-run the workflow.                                                       |
| Gate or filter internal error       | Build fails, previous deployment stays live       | Fix the script; no bad media can go out through a failed build.            |
| Python/ffmpeg missing on the runner | Videos rejected "ffmpeg is missing" (photos fine) | Fix the runner step; re-run.                                               |

## Storage growth (MEASURED)

Measured with realistic 12 MP (4032x3024) synthetic photos (gradients, shapes and sensor-like noise; originals saved at
JPEG q93-95, which is what an iPhone "Most Compatible" JPEG looks like) through the real processor:

| Fixture        | Original | Processed JPEG | 4 WebP variants | Manifests    | In the working tree | Added to git history for one new photo (original + processed + variants) |
| -------------- | -------- | -------------- | --------------- | ------------ | ------------------- | ------------------------------------------------------------------------ |
| Fine noise     | 2.48 MB  | 0.24 MB        | 26 KB           | about 0.2 KB | 0.26 MB             | 2.74 MB                                                                  |
| Typical iPhone | 3.81 MB  | 0.39 MB        | 27 KB           | about 0.2 KB | 0.41 MB             | 4.23 MB                                                                  |
| Heavy noise    | 6.16 MB  | 0.53 MB        | 28 KB           | about 0.2 KB | 0.56 MB             | 6.72 MB                                                                  |

Real photos have more detail than the synthetic ones, so expect processed files of 0.4 to 1.0 MB and variants of 20 to
80 KB each; budget about 5 MB of history per photo. Replacing a photo adds the same again (the old files stay in
history). 20 photos a month is therefore about 100 MB a month, 1.2 GB a year: the "ideally under 1 GB" guidance is
reached within about a year of heavy use. A video adds its original (up to 90 MiB) plus up to 15 MiB of output.

**Git history keeps every raw original forever**, including GPS in the originals. The repository must therefore stay
PRIVATE. Published git history is never rewritten (Lovable sync; no force-push policy), so the originals cannot be erased
from history without breaking that policy. What is public is only the processed output; the gate and scan guarantee that.
If a private original ever has to be removed from history, that is a deliberate, owner-approved history rewrite outside
this pipeline.

## Tests

`src/test/media-pipeline.test.ts` (original pipeline), `media-processor.test.ts` (metadata per format, Display P3,
MPO, unsupported/corrupt, caps, idempotence, repeats, rapid uploads, shared assets, `--list-unreferenced`),
`media-video.test.ts` (HDR with all three filter fallbacks, rotated MOV, portrait, tiers and rejection, duration, source
cap, poster, GPS tags), `media-gate.test.ts` (classification, output filtering, scan failures: planted GPS JPEG, raw
.heic, stray original, oversize, XMP geo), `media-workflow.test.ts` (commit script against real git repositories:
no-op, concurrent push, conflict, retries exhausted; workflow file settings). They build fixtures in temp folders with
Pillow, numpy and ffmpeg and skip with a console message when those are missing.

## NOT verified

- A real GitHub Actions run (the workflow file is reviewed and its script tested locally; the YAML was never executed).
- Whether the bot's `GITHUB_TOKEN` push starts a Cloudflare Workers Build (Cowork test above).
- Whether Pages CMS accepts `.heic`/`.mov` and a 90 MiB upload, and how many commits it makes per file.
- Real iPhone files (HEIC gain maps, Live Photos, Dolby Vision, Display P3 from the camera): fixtures are synthetic; the P3
  test uses a hand-built matrix profile.
- Workers Builds having Python/ffmpeg: not relied on.
- ffmpeg on `ubuntu-latest`: installed from apt when absent; its build may lack `zscale`, in which case the
  `colorspace` fallback (less accurate tone mapping) is used.
