# Asset register

All photographs below are **AI-generated illustrative images** created for the private demonstration (Lovable image generation, December 2, 2026). They do not show Bob, his equipment or his completed work, and carry a "Sample imagery for website demonstration" label while demo mode is on. Replace with approved real photos (upload to `public/uploads/`) before launch, and switch each entry's "Sample photo" setting off only for real work.

| File (public/demo-assets/)             | Source                                                 | License / status            | Placement                             | Illustrative      |
| -------------------------------------- | ------------------------------------------------------ | --------------------------- | ------------------------------------- | ----------------- |
| hero-foam-suv.webp                     | AI-generated                                           | Project-generated, demo use | Home hero, gallery                    | Yes               |
| foam-truck.webp                        | AI-generated                                           | Project-generated, demo use | Exterior Shine, gallery               | Yes               |
| family-backseat.webp                   | AI-generated                                           | Project-generated, demo use | Thorough Clean, home feature, gallery | Yes               |
| interior-refresh.webp                  | AI-generated                                           | Project-generated, demo use | Interior Refresh, About, gallery      | Yes               |
| pet-hair-seat.webp                     | AI-generated                                           | Project-generated, demo use | Home "messy stuff", gallery           | Yes               |
| truck-driveway.webp                    | AI-generated                                           | Project-generated, demo use | Gallery                               | Yes               |
| wheel-detail.webp                      | AI-generated                                           | Project-generated, demo use | Gallery                               | Yes               |
| carpet-after.webp / carpet-before.webp | AI-generated; "before" is an edit of the "after" scene | Project-generated, demo use | Before & after (floor mats)           | Yes — staged pair |
| seat-after.webp / seat-before.webp     | AI-generated; "before" is an edit of the "after" scene | Project-generated, demo use | Before & after (upholstery)           | Yes — staged pair |
| community-driveways.webp               | AI-generated                                           | Project-generated, demo use | Partnerships, home teaser             | Yes               |
| share-card.jpg                         | Crop of hero-foam-suv                                  | Project-generated           | Reserved for social share image       | Yes               |

Logo: `public/uploads/bobs-mobile-detail-logo.webp` is used in the header only if listed in `media.json` `approvedUploads` (currently NOT approved, so the text logo shows). Permission to use it is unconfirmed.

Fonts: Inter and Barlow Condensed, SIL Open Font License, bundled locally via @fontsource packages.

Layout references (competitor screenshots) were used for layout cues only; no content, photography or branding was taken from them.

## Owner photos (Dec 2026)

`public/uploads/work/*.webp` — Bob's own job photos, supplied as Facebook/Instagram screenshots (low resolution, ~300px). Replace with original phone files when available.

**Status: none approved.** `media.json` `approvedUploads` is empty, so none of these render. Before approval the owner must check each photo for license plates, house numbers, faces or other personal details, and confirm resolution is adequate for full-width display (these are low resolution).

## Business Manager branding (derived from the logo)

The Manager header, staging sign-in page and PWA icons use `public/uploads/bobs-mobile-detail-logo.webp` ONLY once it is approved; until then they show the text wordmark and the committed generic icons. Derived icons (`public/manager/icons/*.png`, made by `scripts/make-manager-icons.py`) are NOT committed from this logo yet. Approval status above is unchanged.

After the owner approves the logo in writing:

1. Add `"/uploads/bobs-mobile-detail-logo.webp"` to `approvedUploads` in `src/content/media.json`, and update the "NOT approved" line above.
2. Run `python3 scripts/make-manager-icons.py` (needs Pillow), commit the four PNGs, and record them here as "derived from the approved logo, scaled (source is ~391x200, so large icons are soft)".
3. `npm run build:staging` regenerates `worker/src/brand.generated.ts` and copies the logo for the sign-in page.
