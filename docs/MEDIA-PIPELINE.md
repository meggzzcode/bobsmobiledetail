# Media pipeline (automatic photo and video processing)

Technical reference. The owner never runs anything: he uploads ordinary iPhone photos and
videos in Pages CMS, and a free GitHub Actions job cleans them up and commits the result back.

## What runs where

| Piece                                 | Where                                                      | Notes                                                                                                                                                                                                                                                  |
| ------------------------------------- | ---------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Pages CMS upload                      | Browser, commits to `public/uploads/` on the deploy branch | Unchanged originals land first (several MB each).                                                                                                                                                                                                      |
| `.github/workflows/process-media.yml` | GitHub Actions, `ubuntu-latest`                            | Triggers on push to `claude/bobs-detail-website-engineering-ag2ue4` touching `public/uploads/**` or `src/content/photos.json`, plus manual `workflow_dispatch`. `contents: write` only, no secrets, no third-party actions, no `pull_request` trigger. |
| `scripts/process-uploads.py`          | The runner (Python 3, Pillow, `pillow-heif`, ffmpeg)       | Idempotent. `--root` selects another project copy, `--check` prints what would change and changes nothing, `--baseline` marks existing uploads as processed without touching them (one-off, already done).                                             |
| Commit back                           | Runner                                                     | Message `Process uploaded media [skip media]`, `git pull --rebase`, `git push`. The `[skip media]` marker skips the follow-up run; the script is idempotent anyway.                                                                                    |
| Deploy                                | Cloudflare Workers Builds                                  | Should rebuild on the bot's push (see "Not tested").                                                                                                                                                                                                   |

## What happens to each file

Images (`jpg jpeg png webp heic heif`, any case, any sub-folder):

1. Apply EXIF orientation, convert to sRGB if a colour profile is embedded, strip every piece of metadata (EXIF incl. GPS, XMP, ICC, comments). The result is re-opened and checked; on failure the file is left untouched and reported.
2. Long edge capped at 2400 px (never upscaled, never cropped or stretched).
3. Re-encoded in the same format and extension so CMS references keep working: JPEG q86 optimized progressive, PNG optimized, WebP q85. HEIC becomes `.jpg` (same base name; the `.heic` is deleted and any `src/content/*.json` string equal to the old path is rewritten). Animated files are left as they are.
4. Responsive variants `<path-without-ext>-<N>w.webp` for N in 480, 800, 1280, 1600, each only if N < original width - 100 (WebP q70, method 6).

Videos (`mp4 mov m4v webm`): H.264 High, yuv420p, CRF 28, AAC 96k, `+faststart`, all metadata (incl. GPS) dropped, scaled down only (height <= 720 for landscape, width <= 720 for portrait), output always `.mp4` (references from `.mov` etc. are rewritten). Poster frame at about 1 s: `<name>-poster.webp`, max 800 px wide.

Skipped: derived files (`-NNNw.webp`, `-poster.webp`), dotfiles, SVG and any other type.

## Limits and rejections

- Video longer than 90 s: rejected, not shown on the site.
- Video over 20 MiB after compression: output deleted, rejected. The original is kept unless it is over 25 MiB, in which case it is removed too (the report says so).
- Unreadable or corrupt image or video: left as it is, rejected.
- HEIC when `pillow-heif` is missing: left as it is, reported "needs HEIC support" (the workflow always installs it).
- Rejections are plain-English sentences in `src/lib/media-report.json` (`{"rejected":[{"path","reason","sha"}]}`; `sha` lets later runs skip re-judging the identical file). Entries for files the script deleted are remembered (last 20).

## Files written (all under `src/lib/`)

- `image-variants.json`: `{ "/uploads/x.jpg": { "w", "h", "v": [480, ...] } }` for every readable image in `public/uploads` and `public/demo-assets` (`v` empty when no variants).
- `media-state.json`: `{ path: sha256 of the processed file }`. A file whose hash matches is never re-encoded (re-encoding a JPEG degrades it). A replaced file with the same name has a new hash and is processed again.
- `video-manifest.json`: `{ "/uploads/clip.mp4": { poster, w, h, bytes, seconds } }`.
- `media-report.json`: see above.
- `photo-lastgood.json`: last suitable value of `heroImage`, `aboutImage`, `partnershipImage`, `meetBobImage` from `src/content/photos.json`. A non-`/uploads` path is always suitable; an `/uploads` image must be at least 1200 / 800 / 800 / 600 px wide respectively. Otherwise the previous value is kept.

Removed uploads: their state and manifest entries are dropped and orphaned variants or posters are deleted.

## Repo and hosting size

Estimates (not measured on real phone files): a typical 12 MP iPhone photo is 2 to 4 MB. After processing the JPEG is roughly 0.4 to 0.9 MB, plus about 0.3 to 0.4 MB of WebP variants, so about 1 MB per photo in the working tree. The original upload stays in git history, so the repository grows by about 3 to 5 MB per photo (history is never rewritten). A video is at most 20 MiB each, typically 2 to 8 MB for 15 to 30 s, and the unprocessed original also stays in history. Plan for roughly 0.5 GB per 100 photos in git history and watch GitHub's repository size guidance.

Cloudflare static-asset limits (per-file size and file-count caps): verify against the current Cloudflare Workers Static Assets documentation before relying on them. The pipeline keeps every produced file far below 25 MiB (images at most about 1 MB, videos at most 20 MiB).

## Operating notes

- Only rejected media needs attention: read `src/lib/media-report.json`.
- Running locally: `python3 scripts/process-uploads.py --check` (dry run), then without `--check`. Requires `pip install pillow pillow-heif` and ffmpeg.
- iPhone HDR (HLG) video is converted to SDR yuv420p without tone-mapping, so colours may look slightly flat. Not handled.
- Tests: `npx vitest run src/test/media-pipeline.test.ts` (builds fixtures with Pillow and ffmpeg in a temp copy; skips if Python or Pillow is missing; HEIC and video cases skip without `pillow-heif` or ffmpeg).

## Not tested

- A real GitHub Actions run (workflow YAML only reviewed and formatted, never executed).
- Whether the bot's push re-triggers Cloudflare Workers Builds. Pushes made with the default `GITHUB_TOKEN` do not trigger other GitHub Actions workflows, but a Cloudflare git integration reacts to the push event itself; verify after the first real upload.
- Pages CMS hosted behaviour (commit shape, file naming, the CMS showing the updated file after the bot's commit).
- Real iPhone files (HEIC with depth or gain-map data, Live Photos, HDR video, Display P3 profiles). Fixtures are synthetic.
- A race where the owner uploads again while the job is pushing (handled only by `git pull --rebase`).
