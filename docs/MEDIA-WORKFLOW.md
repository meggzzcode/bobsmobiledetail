# Photos and videos: how it works

## For Bob (no technical steps)

1. **Pick photos on your phone.** Ordinary iPhone photos are fine, upright or sideways. Bigger is better for the
   large spots (homepage, About, Partnerships, Meet Bob). Photos you take with the normal camera are big enough.
2. **Upload them in Edit my website** (also under More > Edit my website photos). Open _Photos & Logo_ (or _Gallery
   photos_ / _Before & after photos_) and choose the photo where you want it.
3. **Save.** Uploading and saving is all it takes. There is no approval step and no tick box. The website updates after
   a short wait.

### How many fit

- Hero (top of the homepage): 1 photo. Homepage preview of your work: up to 3 (turn on _Show on homepage_ for gallery
  photos). One photo per service. About / Meet Bob: 1 or 2. Partnerships: 1 or 2.
- Our Work gallery: up to **12 photos**. A before & after pair counts as **2** (both photos). Up to **2 videos**.
- If you add more than fit, the extras are simply not shown (nothing is deleted) and _My website_ in your Manager says so.

### What happens by itself

- Photos are shrunk to a sensible size and cleaned of hidden information (such as where a photo was taken) before
  visitors see them.
- Gallery photos keep their own shape (portrait stays portrait, landscape stays landscape), uncropped. Only extremely
  wide or tall photos (beyond 2:3 to 16:9) sit whole inside a plain stone-coloured frame. There is no blurred
  background. Small photos are never stretched bigger than they really are.
- Big fixed spots (homepage, About, a service, Partnerships) fill their frame with the middle of the photo.
- If you pick a photo that is too small for a big spot, the website keeps showing your previous photo (or a site sample)
  so the page never looks blurry.
- A new photo that is still being prepared is not shown yet. For a big spot the previous photo stays; for the gallery the
  new photo is left out until it is ready, then appears on its own. Nothing broken or unprocessed is ever published.

### My website page

The _My website_ page in your Manager shows nothing extra when all is well, apart from a small line such as "10 of 12
photos" (and, when full, "Your gallery is full. Replace or remove a photo to add another."). Only when something needs
you does it add a short line: a photo or video that could not be used (with the reason), a photo too small for a big spot
("This photo is too small for the large homepage image. Choose another photo."), more than 12 gallery photos, more
than 2 videos, or "A new photo is still being prepared."

### Short videos (optional)

- Keep clips short (about 30 seconds or less) and shoot them on your phone as usual.
- Add one to a gallery photo with _Short video (optional)_. At most 2 videos show.
- Visitors see the photo with a play button, only if the clip has its preview picture. The video only loads when they
  tap it. It never plays on its own. If a clip cannot be used, the photo still shows normally.

## For the developer

### Two kinds of /uploads files

- **Held legacy files** (`heldUploads` in `src/content/media.json`): the logo and every `/uploads/work/*` file that existed
  when routine uploads were introduced. Their rights are unresolved, so they stay hidden on the live site until an
  owner/agency lists them in `approvedUploads`. Private-demo builds show them through `demoShowUploads`. Nothing releases
  them as a side effect (a test checks every held file is hidden in a production evaluation, with or without the gate).
- **Routine uploads**: any other `/uploads/...` path Bob saves. No checkbox, no approval list. `isApprovedImage` (in
  `src/content/index.ts`) shows them provided the build publish gate allows it.

### Publish gate

`src/lib/media-publishable.generated.json` is written by the build (gitignored, optional) as
`{ "publishable": string[] | null, "pending": string[], "rejected": [{ "path", "reason" }] }`. It is read tolerantly
(`import.meta.glob`, eager). Absent, or `publishable: null`: the gate is inactive and nothing extra is filtered. Active: a
non-held `/uploads` path must be in `publishable`, so unprocessed media is never shown. For the four big spots the
existing resolver falls back to the previous valid photo, then the default (`resolvePlacement`). A gallery item that is not
yet publishable is simply left out and listed as "still being prepared" in the Manager; it appears once processing
finishes (the next build). Gate `rejected` is merged with `media-report.json` `rejected` for the Manager.

### Limits (enforced in code, `src/content/index.ts`)

`applyPhotoBudget`: 12 photos in total, gallery first in order, then displayable before/after pairs (each counts 2, kept
only if both fit); `filterGallery` keeps at most 2 usable videos (a third clip is dropped from its item, the photo stays);
`featuredPhotos` returns at most 3. Extras are withheld, never deleted, never crash, and are counted in `mediaSnapshot`
for `MediaNotices`. In `.pages.yml` the gallery list has `list.max: 12` and the comparisons list `list.max: 6` (Pages CMS
`list: { min, max }` is documented at pagescms.org/docs/configuration/fields/); because one cap spans two files the
runtime cap is the real guarantee.

### Framing (`Photo`, `tileLayout` in `src/lib/media.ts`)

`fit="natural"` (gallery tiles): ratio from the manifest `w`/`h`, clamped to 2:3 .. 16:9; beyond the clamp the photo is
contained on stone; unknown size is a 4:5 cover frame; width is capped at the photo's own pixels. Gallery layout is CSS
columns (masonry). `fit="cover"` (default) is for fixed frames. `fit="contain"` is the viewer. No blur layer exists.

### Existing pieces

- `.pages.yml` `media` (`public/uploads` to `/uploads`), `Photo.tsx` (`imageSrcSet` from `src/lib/image-variants.json`),
  `scripts/make-image-variants.py`, `finalize-static`, `scripts/check-cms-config.mjs`.
- `src/lib/media.ts` reads the manifests: `image-variants.json` (`w`, optional `h`, `v`), `video-manifest.json`,
  `media-report.json`, `photo-lastgood.json`. All may be empty.
- `resolvePlacement` / `PLACEMENT_MIN`: hero 1200, about 800, partnership 800, Meet Bob 600.
- `ClickToPlayVideo` (poster button, `preload="none"`, `playsInline`, controls after the tap, no autoplay attribute) and
  Manager `MediaNotices` / `GalleryCapacity` (render nothing when clean). See `docs/DESIGN-SYSTEM.md`.

### Known limitations

- Not verified: the hosted Pages CMS accepting `heic`/`mov` uploads, showing the `file` field for videos, or how iPhones
  name and orient these files. Test with a real phone before relying on it.
- The too-small check and natural tile shapes need the processing step's manifests; with no entry a photo is simply covered
  and trusted. Variant file names are assumed to be `<name>-<width>w.webp`.
- Last-good fallback depends on `photo-lastgood.json`, which the GitHub Action (`docs/MEDIA-PIPELINE.md`) keeps up to date after each upload.
- Placement checks use widths in the manifest at build time, so a change shows after the next build.
- Video is plain `<video>` with no adaptive streaming; keep clips short.
- Gallery/before-after photos are never blocked for being small; they are shown no wider than their own pixels.

## Test status (2026-12-07)

- Unit/UI tests cover: approval matrix (held, routine, gate pending, gate inactive), caps, notices, natural tile decision. A built-demo Playwright check confirmed no video file request before the click. Screenshots in `docs/design-refinement/media-final/` use synthetic fixtures (LOCAL TESTS).
- NOT verified: hosted Pages CMS enforcing `list.max`, accepting heic/mov and video fields, a real iPhone upload end to end, a real GitHub Actions run, the generated gate file produced by the real build, real HDR/Live Photo files.
- Today's real work photos are 225 to 372 px wide (held legacy files), so a too-small notice appears if one is chosen for a big spot.
