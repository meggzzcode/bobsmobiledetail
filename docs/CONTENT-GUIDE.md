# Editing the website (Pages CMS)

1. Go to https://app.pagescms.org and sign in with the GitHub account that owns the site.
2. Open the site's repository. You'll see four main areas:
   - **Photos & Logo** — logo, homepage/about/partnership photos, gallery photos, before & after pairs.
   - **Services & Prices** — add, edit, hide or reorder services; choose "Request a quote", "Starting at…" or "Fixed price".
   - **Business Information** — phone, email, introduction, hours, service areas, social links, rating, FAQ.
   - **Special Offers** — an announcement bar with an optional end date.
3. Click **Save**. The live site updates in about a minute.

Tips

- Uploaded photos go to the Media library automatically; no code changes are needed.
- Landscape or portrait photos both work — the site crops them neatly.
- Before & after: only shown when both photos are present. Use the same vehicle and angle.
- Hiding a service removes it everywhere, including the quote form.
- Turn off "Sample photo" only for your own real work photos.

## Quote form wording

**Quote Form & Appointment Wording** edits the text under the contact fields, the preferred time windows (customer preferences only — not opening hours or available slots), the appointment notice and the confirmation messages. Quote requests go to the email set in **Business Information**.

## Safety switches

- **Prices confirmed** (Services): your approval to show prices on the LIVE website. Until you turn it on, the live site shows "Request a personalized quote" even if prices are typed in. The private demo and the staging site can show sample prices without it (see "Price visibility" below).
- **Approved photos** (`media.json`): an uploaded photo shows on the live site only after its path is listed as approved. Don't approve photos with license plates, house numbers or people you haven't asked.
- **Permanent ID** (Services) is technical and hidden; you never manage it. See "Service IDs" below.
- **Phone:** one field, any US format; the site formats it and uses it for Call/Text.
- **Adding a photo:** upload it where it's used (gallery, logo, homepage) and save. No approval step for your own photos; only the early logo and work photos on hold (`heldUploads`) need releasing, and that is the website helper's job.
- Quote requests are saved in the private Business Manager inbox (not emailed) once launched.
- **Partnerships page:** the "Call or email Bob" block (Pages CMS: Partnerships > Direct contact) and the "form is optional" note are editable text. The Call and Email buttons use the business phone and email from Business details; do not add claims you cannot back up.

## Service IDs

Every service has a permanent ID (for example `exterior-shine`, `interior-refresh`, `thorough-clean`). Quote links (`/request-quote?service=...`), gallery and before-and-after associations and page anchors use it. Owners never type or manage IDs.

- The ID field in `.pages.yml` is a hidden **string** with the pattern `^[a-z0-9][a-z0-9-]{1,63}$`, not Pages CMS's `uuid` type: the `uuid` type rejects the existing readable IDs, so saving a service would fail. Existing IDs are never changed; renaming a service keeps its ID.
- Pages CMS cannot generate a slug. A **new** service is saved with no ID (the empty field is omitted). The site then derives one from the name (`Pet Hair Rescue` becomes `pet-hair-rescue`, `-2`, `-3` if taken) while building, and it stays the same for as long as the name does not change. To make it permanent (so a later rename cannot change it), the web helper runs `node scripts/ensure-service-ids.mjs` after a new service is added and commits the result. Any ID string is accepted by the site (readable slug, uuid, random token).
- Hide or discontinue a service with **Show on website** off instead of deleting it. A hidden, deleted or unknown ID never breaks anything: an old quote link just opens the normal quote form, and a gallery photo or comparison that points at it stays visible without a link.
- Quote requests store the service **name as the customer saw it** (a snapshot), not the ID, so historical inquiries are unaffected by renames, hiding or deletion.

## Fields that may be empty

Pages CMS removes empty values when it saves (an empty text box, empty list or empty optional date is simply missing from the JSON file). That is expected and safe:

- `scripts/content-shapes.mjs` lists every key of every content file with a safe default (text `""`, number `0`, list empty, switch **off**, i.e. hidden). The site loads each file over those defaults (`src/content/index.ts`), so a missing optional field never crashes a page and never publishes something by accident.
- Optional: announcement description and end date, booking link, social links, email, "Meet Bob" text, rating, hours, service photo, price, inclusions. Required: phone, service name, gallery photo.
- An announcement with no **Hide after** date has no end date and the site never adds one. The field is plain text in the form `2026-12-31` (not a date picker, which can fill in today's date and hide the announcement).
- `scripts/check-cms-config.mjs` (and `src/test/cms-config.test.ts`) accept a configured field that is absent from a file only if it is optional and known in `content-shapes.mjs`; a misspelled field name, or a missing required field, is still an error.
- When you add a new key to a content file, add it to `content-shapes.mjs` and `.pages.yml`; `src/test/cms-serialization.test.ts` fails otherwise.

## Price visibility

| Build                               | Prices shown                                                                                                         |
| ----------------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| Private demo (default)              | Sample prices, with "estimate" wording while unconfirmed                                                             |
| Staging (`VITE_APP_ENV=staging`)    | Sample prices with no estimate or provisional wording; turn off with `VITE_STAGING_SHOW_PRICES=false` (staging only) |
| Production (`VITE_DEMO_MODE=false`) | Only when **Prices confirmed** is on; otherwise "Request a personalized quote"                                       |

The staging display flag is resolved only in `scripts/app-env.mjs` and ignored in production, so staging showing prices can never publish them. The current prices (Exterior Shine from $75, Interior Refresh from $125, Thorough Clean from $175) are NOT owner-approved for production; `pricesConfirmed` stays off until the owner turns it on. Services set to "Request a quote" (or with an empty price) never show a price anywhere.

## To verify in the hosted Pages CMS (cannot be proven locally)

1. Saving a service with a hidden string ID field and the pattern above succeeds; existing IDs are kept; a new service saves with the ID empty.
2. Hidden fields are preserved (not dropped) on save for existing list items.
3. An optional field with a pattern (announcement date, ID) accepts an empty value.
4. Saving an announcement with an empty end date leaves no `expires` value.
5. Image thumbnails: values under `/demo-assets/...` (sample photos) and `/uploads/work/...` may not show thumbnails because the CMS media library is `public/uploads` only; uploads shown under `/uploads/...` should. If sample photos need thumbnails, add a second named media entry for `public/demo-assets`.
6. Pages CMS writes the file with its own key order and formatting; this is harmless.

## Photos and video

- Routine photos need no permission box and no approval step: Bob uploads and saves. The early logo and work photos
  (`heldUploads` in `media.json`) stay on hold until `approvedUploads` lists them; that list is for the agency/owner, not
  for routine uploads.
- Limits: Our Work 12 photos (each before & after pair counts as 2), 2 videos, 3 on the homepage; one photo per service.
- Gallery items may have one optional `video`. Uploads accept heic, heif, mp4, mov, m4v and webm. See `docs/MEDIA-WORKFLOW.md`.
- The four big photos have minimum widths (homepage 1200, About 800, Partnerships 800, Meet Bob 600 pixels); smaller ones fall back to the previous photo.
