# Owner confirmations and sample content register

This is the record of everything on the site that still needs Bob's confirmation, or that is a placeholder until
he supplies the real thing. It exists so the pages themselves can stay clean: placeholders are tracked here, not
explained on the page. Update the Status column as Bob answers. Nothing marked "Needs Bob" goes live unconfirmed.

How to read it: **Where** is the page or screen; **How Bob changes it** is the Pages CMS section (or "developer" if
it is not editable yet).

## 1. Facts Bob must confirm

| Item                                 | Where                               | Current value                                                    | Status                                          | How Bob changes it                |
| ------------------------------------ | ----------------------------------- | ---------------------------------------------------------------- | ----------------------------------------------- | --------------------------------- |
| Service list and descriptions        | Home, Services, quote step 2        | Exterior Shine, Interior Refresh, Thorough Clean                 | Needs Bob                                       | CMS: Services                     |
| Services page capability list        | Services page                       | "Two-step foam wash", "Hand wax", "Leather cleaning" and similar | Needs Bob (confirm each is true, or hide it)    | CMS: Services                     |
| Prices (and that they are final)     | Services, quote step 2              | Sample prices shown in the demo only                             | Needs Bob                                       | CMS: Services (`pricesConfirmed`) |
| Service area: every town he serves   | Home, About, quote form (ZIP check) | Paulding and Cobb counties, a few named towns                    | Needs Bob (full town and ZIP list)              | CMS: Business > Service areas     |
| "Locally owned" / "Independent"      | Home trust strip                    | Owner claim                                                      | Needs Bob                                       | CMS: Home > Trust                 |
| Rating: value and count              | Home, final call-to-action band     | 4.8 / 5, 19 reviews (no date shown, by choice)                   | Needs Bob to confirm and update when it changes | CMS: Business > Google rating     |
| Review quotes word for word          | Home reviews                        | Three excerpts tagged historical                                 | Needs Bob (match Google exactly)                | CMS: Reviews                      |
| Permission to show customer vehicles | Home workmanship photos, Our Work   | His own uploads                                                  | Needs Bob                                       | CMS: Photos                       |
| Licensed / insured wording           | Not shown                           | none                                                             | Do not add until Bob confirms                   | n/a                               |
| Contact details                      | Header, footer, quote text-Bob link | Business phone and email                                         | Needs Bob                                       | CMS: Business                     |

## 2. Placeholders waiting for Bob's real material

| Placeholder                                                      | Where               | What replaces it                            | How it is protected from going live                                                                      |
| ---------------------------------------------------------------- | ------------------- | ------------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| "Meet Bob" wording (sample, first person)                        | Home                | Bob's own words                             | Shown only in a private preview and only while his text is empty (`src/routes/index.tsx`, `SAMPLE_MEET`) |
| Photo slot for Bob                                               | Home "Meet Bob"     | A real photo of Bob (never AI)              | Private preview only, hidden when a real photo is set                                                    |
| One line from Bob on the quote confirmation                      | Quote confirmation  | His own sentence                            | Empty field in the CMS hides it; a sample shows in a private preview only                                |
| AI-generated sample photos (hero, story, services, partnerships) | Several pages       | Bob's own approved photos                   | Labelled "Sample imagery"; listed in `docs/asset-register.md`                                            |
| "From foam to finish" story photos                               | Home (preview only) | Bob's large original photos or a short clip | Private preview only (`SCRUB_BEATS`)                                                                     |

## 3. Needs Bob for how the form behaves

- Does Bob want customers to be able to choose a contact method, or should it always be text first?
- Which details does he truly need to quote? (Current minimum: vehicle type, service, city and ZIP, first name,
  phone. Everything else is optional.)
- Does he want photos? The confirmation screen offers a prefilled text with the customer's name and reference.

## 4. Keeping the site easy for Bob to maintain

Everything Bob should ever need to edit lives in the Pages CMS and `src/content/*.json` (mirrored in `.pages.yml`).
Things that are NOT yet editable by Bob, and need a developer until real media arrives:

- The "From foam to finish" story beats (`SCRUB_BEATS` in `src/routes/index.tsx`).
- The sample "Meet Bob" wording and photo slot (private preview only; his real text goes in CMS Business > Meet Bob).

When Bob supplies photos or footage, move those into content JSON plus `.pages.yml` before launch. Rules to keep it
simple: one place per fact, labels written in Bob's words, no hidden settings, no developer needed for text or photos.

## 5. How to use this register

Before any launch review, every row in section 1 must be "Confirmed" and every row in section 2 must be replaced
or consciously removed. Record the date and what Bob said.

## About page story (draft wording, Bob to rewrite)

- The About page has an "Our story" section (Business > About page story in the CMS): why Bob loves the work, what the business is, and the mission.
- Until Bob fills it in and switches it on, the draft wording in `src/routes/about.tsx` (`SAMPLE_STORY`) shows only in the private preview, labelled as a draft. It is never shown on the live site.
- The draft states no history (no years, no origin story, no claims); Bob confirms or replaces every line.
- Decision: no face or portrait of Bob is shown or generated. The "Meet Bob" photo slot only appears if Bob uploads a real photo.
