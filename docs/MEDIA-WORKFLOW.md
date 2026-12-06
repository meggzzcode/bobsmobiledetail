# Photos and videos: how it works

## For Bob (no technical steps)

1. **Pick photos on your phone.** Ordinary iPhone photos are fine, upright or sideways. Bigger is better for the
   large spots (homepage, About, Partnerships, Meet Bob). Photos you take with the normal camera are big enough.
2. **Upload them in Edit my website.** Open _Photos & Logo_ (or _Gallery photos_ / _Before & after photos_) and choose
   the photo where you want it.
3. **Tick the permission box.** "I took this photo, or I have permission to share it, and anyone recognizable in it
   agreed." Only tick it if that is true. A photo that is not ticked stays hidden from visitors.
4. **Save.** The website updates after a short wait.

### What happens by itself

- Photos are shrunk to a sensible size and cleaned of hidden information (such as where a photo was taken) before
  visitors see them.
- Photos that are a different shape from their frame are shown whole on a soft blurred background instead of being
  chopped. Small photos are never stretched bigger than they really are.
- If you pick a photo that is too small for a big spot, the website keeps showing your previous photo (or a site sample)
  so the page never looks blurry.

### Photo check

On the _My website_ page in your Manager, **Photo check** shows the four big photos with either "Looking good" or
"This photo is too small for this spot, so your previous photo is showing. Pick a larger one in Edit my website." It
also counts how many gallery photos are showing, how many are "waiting for your OK (tick the permission box)", and lists
any photo or video that could not be used, with the reason and "Pick a different photo or video."

### Short videos (optional)

- Keep clips short (about 30 seconds or less) and shoot them on your phone as usual.
- Add one to a gallery photo with _Short video (optional)_ and tick the permission box.
- Visitors see the photo with a play button. The video only loads when they tap it. It never plays on its own.
- If a clip is too large or cannot be used, Photo check tells you and the photo still shows normally.

## For the developer

### What already existed (extended, not duplicated)

- `.pages.yml` `media` (`public/uploads` to `/uploads`), image fields, the older _approved photos_ list in
  `media.json` (still honoured).
- `src/content/index.ts` `isApprovedImage`: demo shows uploads, live needs approval. Now also accepts owner-confirmed
  paths (5th optional parameter).
- `Photo.tsx` (`imageSrcSet` from `src/lib/image-variants.json`), `scripts/make-image-variants.py`, `finalize-static`,
  `scripts/check-cms-config.mjs` (checks field names against `content-shapes.mjs`, not field types).

### Added

- `src/lib/media.ts` reads the manifests: `image-variants.json` (`w`, optional `h`, `v`), `video-manifest.json`,
  `media-report.json`, `photo-lastgood.json`. All may be empty.
- `resolvePlacement` / `PLACEMENT_MIN` in `src/content/index.ts`: hero 1200, about 800, partnership 800, Meet Bob 600.
  Applied once where `business` is built, so every call site already gets the resolved photo.
- `ownerConfirmed` (gallery items, comparison items) and `photosConfirmed` (photos.json). Nothing existing is confirmed.
  Before/after still needs `verified` and both photos approved.
- `Photo fit="smart"`, `ClickToPlayVideo`, Manager `PhotoCheck`. See `docs/DESIGN-SYSTEM.md`.

### Known limitations

- Not verified: the hosted Pages CMS accepting `heic`/`mov` uploads, showing the `file` field for videos, or how iPhones
  name and orient these files. Test with a real phone before relying on it.
- Smart framing and the too-small check need the processing step's manifests; with no entry a photo is simply covered
  and trusted. Variant file names are assumed to be `<name>-<width>w.webp`.
- Last-good fallback depends on `photo-lastgood.json`, which the GitHub Action (`docs/MEDIA-PIPELINE.md`) keeps up to date after each upload.
- Placement checks use widths in the manifest at build time, so a change shows after the next build.
- Video is plain `<video>` with no adaptive streaming; keep clips short.
- Gallery/before-after photos are never blocked for being small, only framed.

## Test status (2026-12-06)
- Local, passing: pipeline fixtures (rotated iPhone JPEG with GPS, HEIC, oversized, low-res, PNG, corrupt, videos, idempotency), resolver and framing unit tests, click-to-play, Photo check states, visual framing at 390 and 1440, mobile and live e2e flows, Lighthouse unchanged (Home LCP 4.3 s, score 81; CLS 0).
- NOT verified: hosted Pages CMS accepting heic/mov and video fields, a real iPhone upload end to end, a real GitHub Actions run, whether the Action's follow-up commit re-triggers Workers Builds, real HDR/Live Photo files.
- Today's real work photos are 225 to 372 px wide, so Photo check will report the About photo as too small until Bob uploads originals.
