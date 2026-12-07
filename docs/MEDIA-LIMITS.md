# Media and pipeline limits (research notes)

Retrieved 2026-12-07 from official docs only. Each fact is followed by URL. "NOT VERIFIED" = not stated in the official page read.
Base URLs: PCMS = https://pagescms.org/docs ; GH = https://docs.github.com/en ; CF = https://developers.cloudflare.com

## A. Pages CMS
| # | Fact | Source (retrieved 2026-12-07) |
|---|------|-------|
| A1 | Media library keys: `input`, `output`, `name`, `categories`, `extensions` ("Allowed extensions... Overrides `categories`"), `rename`, `maxsize`. Image/file/rich-text fields can override types, `rename`, `maxsize`. | PCMS/configuration/media/ |
| A1 | Image field: `extensions`, `maxsize`, `multiple: true or {max: N}`, `unique`, `rename`, `media`, `path`. File field adds `categories` (incl. `video`). | PCMS/configuration/fields/image/ ; PCMS/configuration/fields/file/ |
| A1 | Upload refusal for disallowed types is described in the media guide ("if an upload is refused, ask the project manager which types are allowed"), so extensions are enforced in the UI. Whether .heic/.heif/.mov are accepted when listed: NOT VERIFIED (no format whitelist documented; plausible but unconfirmed). HEIC conversion on upload: NOT VERIFIED (no page mentions conversion or resizing). | PCMS/guides/media/ |
| A2 | `maxsize` exists (bytes or "500KB", "2MB", "1GB"; multiples of 1024); field + library values combine and the smaller applies. No global/default upload cap is documented. | PCMS/configuration/media/ ; fields/image/ |
| A3 | `list: {min, max}` exists on any field ("list: true" makes it repeatable) and the page says they are checked before saving. Note: this is for `list`, distinct from image `multiple: {max}`. UI enforcement beyond "checked before saving": NOT VERIFIED. | PCMS/configuration/fields/ |
| A4 | GitHub App permissions (self-hosted app doc): Contents read+write; Actions read+write; Metadata read; Email addresses read; Administration read+write only with `--templates`. Hosted Pages CMS permission list and private repo support: NOT VERIFIED (no page mentions private repos). | PCMS/self-hosting/github-app/ |
| A5 | "Every save is a Git commit" / "Each save is one commit to the current branch"; you work on one branch at a time, each branch has its own `.pages.yml`. Commits per uploaded file: NOT VERIFIED (media guide says files upload in order and a failure does not stop the rest, implying per-file handling, but no commit count is stated). | PCMS/how-it-works/ ; PCMS/guides/media/ |
| A- | Roles/permissions need Pro on hosted Pages CMS; without roles collaborators can edit everything `.pages.yml` exposes on every branch. | PCMS/guides/roles/ |

## B. GitHub
| # | Fact | Source |
|---|------|-------|
| B1 | Git warns above 50 MiB, blocks above 100 MiB (LFS needed). Browser uploads capped at 25 MiB. | GH/repositories/working-with-files/managing-large-files/about-large-files-on-github |
| B1 | Contents API: PUT create/update size limit NOT VERIFIED (page lists only read tiers: 1 MB full, 1-100 MB raw only, >100 MB unsupported). Do not run create/update in parallel (409/errors); run serially. | GH/rest/repos/contents |
| B2 | Repo size: "ideally less than 1 GB, and less than 5 GB is strongly recommended". | same as B1 |
| B3 | Free plan: $12/month included compute (monetary, not fixed minutes), 500 MB artifact storage (shared with Packages), 10 GB cache per repo. Rates: Linux 2-core $0.006/min (1-core $0.002), Windows 2-core $0.010, macOS $0.062. Implied Linux 2-core allowance ~2,000 min/month (my arithmetic: 12 / 0.006). Public repos on standard runners are free. Resets each billing cycle. Without a payment method usage is blocked when exhausted. Storage overage $0.25/GB-month artifacts, $0.07 cache. | GH/billing/managing-billing-for-your-products/managing-billing-for-github-actions/about-billing-for-github-actions |
| B3 | Job time limit 6 h (GitHub-hosted); workflow run 35 days; Free plan 20 concurrent jobs (5 macOS); GITHUB_TOKEN API 1,000 req/h/repo. Default `timeout-minutes`: NOT VERIFIED (page truncated). | GH/actions/reference/limits ; GH/actions/reference/workflows-and-actions/workflow-syntax |
| B4 | "Events triggered by the GITHUB_TOKEN will not create a new workflow run" (exceptions: workflow_dispatch, repository_dispatch; pull_request opened/synchronize/reopened run in approval-required state). Whether a token push still delivers `push` webhooks to installed Apps/integrations: NOT VERIFIED (page silent; it only recommends a GitHub App token or PAT to trigger workflows). | GH/actions/concepts/security/github_token ; GH/actions/using-workflows/triggering-a-workflow |
| B5 | Once any permission is set, unspecified ones become `none`; `contents: write` e.g. allows creating a release; default comes from enterprise/org/repo setting. What `contents: write` allows for pushes, and branch protection interaction: NOT VERIFIED on pages read. | GH/actions/reference/workflows-and-actions/workflow-syntax |

## C. Cloudflare
| # | Fact | Source |
|---|------|-------|
| C1 | Static assets: 25 MiB max per file (Free and Paid); max files per version 20,000 Free / 100,000 Paid. | CF/workers/platform/limits/ |
| C2 | Workers Builds Free: 3,000 build minutes/month; no build-count cap stated; 20 min per build; 1 concurrent build; 2 vCPU, 8 GB. | CF/workers/ci-cd/builds/limits-and-pricing/ |
| C2 | Build image: Node 22.23.4 and 24.22.1 (default 24.22.1), Python 3.14.8, pip 26.2.2, uv, pipx, poetry, Go, Ruby, Bun, Hugo. ffmpeg not listed (treat as absent). | CF/workers/ci-cd/builds/build-image/ |
| C2 | Build watch paths: include default `*`, exclude default none; excludes applied first; `*` at start/end of rule; build skipped if no path matches. Never skipped for zero-file-change pushes or pushes with 3,000+ files / 20+ commits. | CF/workers/ci-cd/builds/build-watch-paths/ |
| C2 | Bot/GitHub-App-authored pushes triggering builds: NOT VERIFIED. Private repo support: NOT VERIFIED (integration page: choose "All repositories" or "Only select repositories"; private not mentioned). | CF/workers/ci-cd/builds/git-integration/github-integration/ |
| C3 | Build vars documented: `CI=true`, `WORKERS_CI=1`, `WORKERS_CI_BUILD_UUID`, `WORKERS_CI_COMMIT_SHA`, `WORKERS_CI_BRANCH`; available to build/deploy/preview commands. A build API token is auto-generated (Workers Scripts/KV/R2/Routes edit; D1 not listed) and used to deploy. Whether `CLOUDFLARE_API_TOKEN` / `CLOUDFLARE_ACCOUNT_ID` are exported into the build env: NOT VERIFIED. Auto token lacking D1 scope matters for a D1 pre-deploy check; add your own token as a build secret. | CF/workers/ci-cd/builds/configuration/ |
| C4 | Worker script 64 MiB uncompressed (no compressed limit); static assets count separately by file size/count above. ~40 images + 2 short videos is far below 20,000 files; each file must be <25 MiB. | CF/workers/platform/limits/ |

## D. iPhone media sizes
| Fact | Source |
|---|---|
| 1 minute of 1080p (default iPhone camera / iMovie export): about 70-105 MB. | https://support.apple.com/en-us/127765 (Compress a video on iPhone) |
| 4K at 30 fps HEVC (Final Cut Camera): "may use more than 175 MB" per minute. | https://support.apple.com/guide/final-cut-camera/set-the-video-format-dev14d309a3f/ios |
| HEVC vs H.264 per-minute figures, 4K60, and 1080p60: NOT VERIFIED from Apple. | - |
| 12MP HEIC/JPEG typical size: Apple gives no direct figure. ProRAW 12MP ~25 MB and "10 to 12 times larger than HEIF or JPEG" implies roughly 2-2.5 MB (derived, not published). | https://support.apple.com/en-us/119916 |
| HEIF/HEVC compress better than JPEG/H.264 at same quality; Camera > Formats chooses High Efficiency (HEIF) vs Most Compatible (JPEG). | https://support.apple.com/en-us/116944 |

## E. Implications for a small-business owner (estimates, not documented figures)
Two gallery replacements/month at ~10 photos each = ~20 photos x ~2-3 MB = ~40-60 MB/month of new images; replaced files stay in git history, so the repo grows ~0.5-0.7 GB/year from photos. One 30-60 s 1080p video per quarter is ~35-105 MB, so ~0.15-0.4 GB/year. Expect ~1 GB/year total, i.e. the 1 GB "ideal" size is reached within a year or two unless images are resized/compressed before commit. Actions: each CMS save is one commit; if a workflow runs ~2-5 min per push and there are ~10-20 pushes/month, usage is ~50-100 Linux minutes, far below the ~2,000-minute implied allowance. Workers Builds: ~10-20 builds/month at ~2-5 min = well under 3,000 min. Possible recurring costs: (1) Actions minutes/storage if artifacts are kept (500 MB shared cap, usage blocked without payment method, not billed); (2) repo size passing GitHub's 1-5 GB guidance after several years; (3) Pages CMS Pro if roles or cloud storage are wanted; (4) Workers Free request limits (429 for asset requests when exceeded). Videos over 25 MiB cannot be served as static assets (Cloudflare) and over 25 MiB cannot be uploaded in the GitHub browser UI; 100 MiB blocks git push.

## NOT VERIFIED list
- Pages CMS: .heic/.heif/.mov acceptance when listed; HEIC conversion on upload; documented global upload size cap; private repo support; hosted app permissions; commits per uploaded file; UI enforcement details of `list.min/max`.
- GitHub: Contents API PUT size limit; whether GITHUB_TOKEN pushes still deliver `push` webhooks to Apps; branch protection interaction with `contents: write`; default `timeout-minutes`; fixed-minute Free allowance (docs now express $12 compute).
- Cloudflare: private repo support for Workers Builds; builds for bot/App-authored pushes; CLOUDFLARE_API_TOKEN/ACCOUNT_ID exported to build env; ffmpeg presence.
- Apple: HEVC/H.264 4K60 and 1080p60 per-minute sizes; direct 12MP HEIC/JPEG sizes.
