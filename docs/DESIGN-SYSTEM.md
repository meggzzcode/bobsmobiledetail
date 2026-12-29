# Design system (phase 1: tokens, motion, shell, home)

Direction: **understated luxury, everyday convenience, authentic local personality.** A premium independent
automotive-care studio feel for families, commuters, pickup/SUV owners and pet owners. Predominantly light and warm,
with selected charcoal sections for contrast. No neon, glass, gradient buttons, glowing outlines, bubbles, fake scarcity
or popups. Everything below lives in `src/styles.css` (tokens, type, spacing, motion) and `src/components/site/*`.

Before/after screenshots: `docs/design-refinement/home/`.

## 1. Colour tokens

Raw colour values exist in **one place**: the palette block in `:root` of `src/styles.css`. Components use the semantic
Tailwind names (`bg-paper`, `text-muted-ink`, ...).

| Token                      | Value                   | Use                                                                |
| -------------------------- | ----------------------- | ------------------------------------------------------------------ |
| `paper`                    | `#F7F8F6` neutral white | page canvas, header, mobile bar                                    |
| `warm`                     | `#F6F3EC` warm ivory    | sparingly: Meet Bob and testimonial warmth only                    |
| `stone`                    | `#E9ECE8` cool stone    | alternate sections, trust strip, quiet panels                      |
| `ink`                      | `#172125` charcoal      | headings on light, dark sections                                   |
| `ink-2`                    | `#0F1719`               | footer                                                             |
| `surface`                  | `#1F2C31`               | raised charcoal (photo placeholders, dark panels)                  |
| `teal-deep`                | `#085A63`               | principal action and link colour on light; deep-teal CTA band      |
| `teal`                     | `#16CBCD`               | brand moments and actions on **dark** only                         |
| `pink`                     | `#E850CA`               | logo rule, accent line, tiny details. Never body or important text |
| `slate`                    | `#2C3538`               | body copy on light (older pages use `text-slate/80`)               |
| `muted-ink`                | `#59605D`               | secondary copy on light (5.2:1 or better on paper and stone)       |
| `mist`                     | `#BCC5C2`               | secondary copy on dark                                             |
| `line-light` / `line-dark` | `#D8DDD9` / `#2F3E43`   | thin dividers                                                      |
| `pink-deep`                | `#690D58`               | demo notice bar only                                               |

shadcn variables are re-pointed: `--primary` is deep teal, `--secondary/--muted/--accent` are stone, `--ring` deep teal,
`--input` `#7C837F` (3:1 field border), `--radius` 0.375rem (modest corners).

**Contrast is enforced** by `src/test/contrast.test.ts`: every text pair the interface uses must be at least 4.5:1, large
text and UI (focus ring, field border, magenta rule) 3:1, including translucent `slate/70-80` and `white/90` text.
Change a token and run the test.

Focus ring (`:focus-visible`): 2px deep-teal outline plus a 2px ivory halo, so it reads on ivory, stone, charcoal and
photographs. `.on-dark` (charcoal sections, footer, menu sheet) switches the ring to bright teal with a charcoal halo;
`.on-brand` (deep-teal band) uses an ivory ring. Put `on-dark` on every charcoal section you add.

## 2. Typography

Fonts unchanged: Barlow Condensed (display, 700 for headings; 800 and 600 stay available but are not preloaded or used on
home) and Inter (400 body, 600 emphasis). Home uses only Inter 400/600 and Barlow 700, so three font files load.
Sentence-case headings; uppercase only on short `eyebrow` labels. Avoid `font-medium` (Inter 500) in new work: it adds a
font download for no visible gain.

| Utility     | Size (fluid)                             | Mobile / desktop | Use                                         |
| ----------- | ---------------------------------------- | ---------------- | ------------------------------------------- |
| `h-display` | `clamp(2.4rem, 1.3rem + 3.6vw, 4.75rem)` | 38 / 76 px       | page hero h1                                |
| `h-section` | `clamp(1.75rem, 1.1rem + 2.2vw, 3rem)`   | 28 / 48 px       | section heading                             |
| `h-sub`     | `clamp(1.25rem, 1rem + 1vw, 1.875rem)`   | 20 / 30 px       | card/step/area titles                       |
| `text-lead` | `clamp(1rem, .95rem + .25vw, 1.1875rem)` | 16 / 19 px       | intro paragraph                             |
| body        | 17 px (`body`)                           | 16-18            | everything else; inputs stay at least 16 px |
| `eyebrow`   | 12 px, 0.14em, uppercase                 |                  | short labels                                |

Headings use `text-wrap: balance`, paragraphs `text-wrap: pretty`.

## 3. Layout and spacing

- `wrap` max 1240 px (gutter 16 to 64 px; 28 px on tablets). `wrap-wide` max 1440 px for photographic sections.
- `section-y`: 40 px mobile, 52 to 72 px tablet, 64 to 96 px desktop.
- `bleed` pulls an element to the screen edge inside `wrap`. The home hero shows the editorial split: text aligned to the
  wrap edge, photograph flush to the right viewport edge from `lg`.
- Hairlines: `rule`, `divide-line-light`, `border-line-light`. Editorial asymmetry (offset columns, staggered photo strip)
  instead of repeating card boxes. No shadows.
- Section sequence on light pages alternates `paper` and `stone`, with one charcoal section and the deep-teal CTA band.

## 4. Components

| Piece                           | File               | Notes                                                                                                                                                                                                                                       |
| ------------------------------- | ------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `btn()` variants                | `site/btn.ts`      | `primary` deep teal on light; `teal` bright teal on dark; `light` ivory on deep teal/charcoal; `outlineLight`; `outlineDark`; `ink`. No gradients                                                                                           |
| `Logo`                          | `site/Logo.tsx`    | approved image else typographic wordmark ("Bob's" + magenta rule + MOBILE DETAIL). `tone="dark"` on charcoal                                                                                                                                |
| `Header`, `MobileBar`, `Footer` | `site/Shell.tsx`   | ivory header (Services, Our Work, About & Areas, Partnerships, Request a quote), full-screen charcoal menu sheet, ivory sticky Call/Text/Request bar (hides while typing, safe-area aware, not on quote/manager), organised charcoal footer |
| `SectionHead`                   | `site/Section.tsx` | eyebrow, heading, intro; `rule` adds the teal-to-magenta accent line (max one or two per page)                                                                                                                                              |
| `ServicePanel`                  | `site/blocks.tsx`  | catalogue entry: photo, numeral, name, line, price (existing gated policy), "Request a quote" (preselected) + details link. Rows below `md`, columns from `md`. `layout="row"` is the unchanged Services page layout                        |
| `Reviews`                       | `site/blocks.tsx`  | one featured quote + up to two quieter ones, rating text from `business.rating`, no carousel                                                                                                                                                |
| `FinalCTA`                      | `site/blocks.tsx`  | deep-teal band, ivory button                                                                                                                                                                                                                |
| `Photo`                         | `site/Photo.tsx`   | unchanged contract (approval gate, srcset, sample tag)                                                                                                                                                                                      |
| `Reveal`, `HeroSettle`          | `site/motion.tsx`  | see section 5                                                                                                                                                                                                                               |
| `.photo-lift`                   | styles.css         | 1.02 hover scale on fine-pointer devices only                                                                                                                                                                                               |

## 5. Motion system

CSS tokens: `--motion-fast` 180 ms, `--motion-base` 500 ms (400 ms on phones), `--motion-slow` 700 ms, `--ease-out`
`cubic-bezier(.22,.61,.36,1)`, `--reveal-distance` 10 px (6 px on phones).

**Progressive enhancement.** `Reveal` and `HeroSettle` render fully visible on the server and without JavaScript. After
hydration `Reveal` hides an element only if it is still below the viewport (`data-reveal="pending"`), observes it with one
shared `IntersectionObserver`, waits for its images to load (1.5 s cap), then settles it once (`data-reveal="done"`).
Content already on screen is never touched, so nothing flashes. With no `IntersectionObserver`, or under reduced motion,
nothing is hidden at all. Only `opacity` and `transform` animate, so there is no layout shift.

| Where                                                                                                                      | Purpose                 | Trigger               | Duration                                                                                         | Desktop | Mobile     | Reduced motion                     | Owner-content compatibility                           |
| -------------------------------------------------------------------------------------------------------------------------- | ----------------------- | --------------------- | ------------------------------------------------------------------------------------------------ | ------- | ---------- | ---------------------------------- | ----------------------------------------------------- |
| Home hero photo (`HeroSettle`)                                                                                             | quiet arrival           | first paint           | 700 ms, scale 1.015 to 1                                                                         | yes     | off        | off                                | any image; clipped by a wrapper so it cannot overflow |
| Home sections (services entries, workmanship photos, steps, reviews, meet/areas, partnerships, final CTA) (`Reveal`)       | pacing                  | enters viewport, once | 500 ms (400 mobile), 10 px (6 mobile) rise + fade; photo stagger 0/90/180 ms (services 0/80/160) | yes     | shorter    | off, content static                | wraps any content; list lengths unaffected            |
| `FinalCTA` (all pages that use it)                                                                                         | pacing                  | enters viewport, once | as above                                                                                         | yes     | shorter    | off                                | title/body/cta are props                              |
| Buttons (`btn()`)                                                                                                          | feedback                | hover, press          | 180 ms colour, 1 px press                                                                        | yes     | press only | instant                            | n/a                                                   |
| Links with `Arrow`                                                                                                         | affordance              | hover                 | 2 px nudge, 180 ms                                                                               | yes     | no hover   | instant                            | n/a                                                   |
| Header/footer links                                                                                                        | feedback                | hover                 | 180 ms colour                                                                                    | yes     | no         | instant                            | n/a                                                   |
| Photo hover (`.photo-lift`)                                                                                                | affordance              | fine-pointer hover    | 700 ms, scale 1.02                                                                               | yes     | no (touch) | off                                | n/a                                                   |
| Accent line under "The difference is in the details."                                                                      | brand detail            | static                | none                                                                                             | yes     | yes        | yes                                | `rule` prop on `SectionHead`                          |
| Quote: option cards, calendar trigger, "Additional details" chevron                                                        | feedback                | select, press         | 180 ms colour / rotate                                                                           | yes     | yes        | instant                            | n/a                                                   |
| Quote: calendar (popover desktop, bottom sheet phone), validation summary and field errors, review and confirmation panels | functional state change | open, select, submit  | library default for the sheet; the rest appear instantly                                         | yes     | yes        | sheet transition off               | n/a                                                   |
| Manager: tabs, sidebar links, list rows, tiles, buttons                                                                    | feedback                | hover, press          | 180 ms colour                                                                                    | yes     | press only | instant                            | n/a                                                   |
| Manager: loading skeleton                                                                                                  | status                  | while loading         | pulse                                                                                            | yes     | yes        | off (`motion-reduce:animate-none`) | n/a                                                   |

Omitted on purpose: scroll hijacking, forced smooth scrolling, parallax, splash screens or loaders, marquees, counters,
rotating or floating elements, auto-rotating carousels, repeated entrances, glow or pulse effects, hover-only information.
Not built: a site-level decorative-motion toggle (`motion` content field). Visitors already control motion through their
system "reduce motion" setting, which fully disables decorative movement; a second owner switch would need a content
field, CMS entry and tests for little gain.

## 6. Home page

Order: header, hero (45/55 editorial split on ivory; phones: headline and action first, photo directly beneath), trust
strip, services ("Find your perfect clean."), workmanship on charcoal ("The difference is in the details."), process
("More time for what matters."), verified customer feedback, Meet Bob + service areas, partnerships preview, deep-teal
final CTA ("Your car deserves a fresh start."), footer.

- The h1 is `business.tagline` (split into two lines at the sentence break), so it stays CMS-driven.
- Workmanship shows a plain gallery preview, not before/after, because the only paired photos in content are flagged
  `illustrative` (sample pairs, not Bob's work). If real, approved pairs are added later, a comparison can return.
  The owner's work photos are small portraits (about 300 px wide), so they are shown near native size as a staggered strip.
- FAQ and the "pet hair / back seat" story blocks were removed from the home page to shorten it. `faq.json` and
  `home.customerStory` are still in content for Services/About to use.
- New optional copy fields (all in `home.json`, `.pages.yml` "Homepage", `scripts/content-shapes.mjs`):
  `hero`, `trust.items`, `servicesIntro`, `workmanship`, `meet`, `finalCta`; `howItWorks` and `partnershipTeaser`
  copy updated. Service order is now Exterior Shine, Interior Refresh, Thorough Clean (`order` in `services.json`).

## 7. Re-skinning for another client

1. Change the palette block in `src/styles.css` (and fonts if desired, via `@fontsource` + the `--font-*` tokens).
2. Run `npx vitest run src/test/contrast.test.ts`; fix any pair it reports.
3. Replace content in `src/content/*.json` (tagline, services, photos, reviews, area). No component edits are needed.
4. Logo: set `logo` in `photos.json` once the owner approves it; until then the typographic wordmark is used.

## 8. For the other pages (reuse list)

Use `bg-paper` / `bg-stone` sections with `section-y` and `wrap`; `SectionHead` (+ `rule` once); `h-display`, `h-section`,
`h-sub`, `text-lead`, `eyebrow`; `btn({variant:"primary"})` on light, `teal` on charcoal, `light` on the teal band; `Reveal`
around selected blocks (not every block) and `HeroSettle` for a page hero; `.on-dark` on charcoal sections; `FinalCTA`;
`photo-lift` on photographic links. Prefer asymmetric two-column compositions and hairlines over card grids. Avoid
`font-medium`, shadows, `text-teal` on light backgrounds (use `text-teal-deep`) and magenta text.

## 9. Services, Our Work, About, Partnerships (phase 2)

Before/after screenshots: `docs/design-refinement/{services,our-work,about,partnerships}/` (390 and 1440 wide; "before" is the pre-redesign site).

- **Services** (`routes/services.tsx`, `site/service-catalogue.tsx`): ivory hero with text anchors, then an editorial catalogue (`ServiceEntry`: photo, numeral and focus, name, line, price through `priceLabel`, "Best for", a `Details` expander, quote link preselected with `service=<id>`). `ServiceCompare` is a real `<table>` from `md`, stacked accordion entries on phones (no horizontal scroll). Works for 0..N services; the compare section needs two or more. `ServicePanel` (blocks.tsx, used by Home) is unchanged.
- **Our Work** (`routes/our-work.tsx`): ivory hero, underline filters (same `?category=` links), a 2/3/4-column gallery whose tiles are fixed-ratio boxes (4:5 with a square every third) so nothing shifts as images load; from `lg` columns 2 and 4 are offset. Tiles are about 296px wide at most, matching the 225 to 372px work photos. Lightbox: Radix Dialog (focus trap, Escape, labelled title and description, live "N of M", arrow keys, swipe, 11px+ touch targets).
- **BeforeAfter** (`site/BeforeAfter.tsx`): `role="slider"` with `aria-valuenow`, drag (pointer events, `touch-action: pan-y`), arrow/Page/Home/End keys, visible Before and After labels, starts at 50 and never moves itself, nothing animated. It renders only for a pair the owner has marked `verified` in `comparisons.json` (and is not `illustrative`) with both images approved. Illustrative sample pairs show only in private previews, under a "Sample comparison" heading and a "not Bob's completed work" label, never in production. If either image fails to load it renders nothing. With no showable pair the section is omitted and the gallery stands alone.
- **About** (`routes/about.tsx`): ivory intro with Call action; an approved owner photo (`photos.json` `meetBobImage`) if present, otherwise a typographic pull-quote from `business.positioning`; the mobile-service model in three ideas; service areas as an expandable list on charcoal; contact block.
- **Partnerships** (`routes/partnerships.tsx`): a brochure for property managers: hero with Call and Email, three benefits, service-day concept (`serviceDay`), who it suits, four steps, simple pilot (`pilot`) on charcoal, eleven FAQs (permission, insurance, parking and work areas, water and electricity, wastewater, scheduling, participation, weather, payment, recurrence, programme status). Unconfirmed operational facts are worded "subject to agreement" or "Bob will confirm during your conversation". The inquiry form and its logic are untouched and remain optional.
- New optional content: `comparisons.items[].verified`, `partnerships.serviceDay`, `partnerships.pilot` (mirrored in `scripts/content-shapes.mjs` and `.pages.yml`). Resilience tests: `src/test/design-resilience.test.tsx`.

### Motion inventory (phase 2 pages)

| Where                                          | Purpose        | Trigger               | Duration                      | Desktop | Mobile  | Reduced motion  | Owner-content compatibility            |
| ---------------------------------------------- | -------------- | --------------------- | ----------------------------- | ------- | ------- | --------------- | -------------------------------------- |
| Services: capabilities heading (`Reveal`)      | pacing         | enters viewport, once | 500 ms (400 mobile) rise+fade | yes     | shorter | off             | any text                               |
| Services: `Details` chevron                    | state feedback | click                 | 180 ms rotate                 | yes     | yes     | instant         | n/a                                    |
| Services: compare accordion                    | disclosure     | click                 | Radix accordion               | n/a     | yes     | instant         | any number of services                 |
| Our Work: gallery photo hover                  | affordance     | fine-pointer hover    | 700 ms, scale 1.02            | yes     | no      | off             | fixed-ratio box clips it               |
| Our Work: sample comparison heading (`Reveal`) | pacing         | enters viewport, once | as above                      | yes     | shorter | off             | n/a                                    |
| Our Work: BeforeAfter handle                   | direct control | drag or keys          | none (follows the pointer)    | yes     | yes     | same, no easing | never auto-moves                       |
| Our Work: viewer                               | disclosure     | open, close           | Radix dialog fade/zoom 200 ms | yes     | yes     | instant         | any photo count                        |
| About: approach copy (`Reveal`)                | pacing         | enters viewport, once | as above, 80 ms stagger       | yes     | shorter | off             | optional Meet Bob text                 |
| About: areas accordion                         | disclosure     | click                 | Radix accordion               | yes     | yes     | instant         | any number of areas                    |
| Partnerships: hero photo (`HeroSettle`)        | quiet arrival  | first paint           | 700 ms, scale 1.015 to 1      | yes     | off     | off             | any image                              |
| Partnerships: service-day block (`Reveal`)     | pacing         | enters viewport, once | as above, 80 ms stagger       | yes     | shorter | off             | section omitted when its copy is empty |
| Partnerships: FAQ                              | disclosure     | click                 | Radix accordion               | yes     | yes     | instant         | any number of questions                |

## 9. Quote request and Business Manager (phase 2)

**Quote.** Six numbered groups in a fixed order (Vehicle, Service and condition, Location, Appointment, Contact,
Additional details), each a heading column plus fields from `md`, stacked on phones. The order follows how a customer
thinks (what, where, when, who) and keeps the optional parts last. Required and optional are written out; every error
is text with an icon, linked from an alert summary and tied to its field with `aria-describedby`. Values are kept when
validation fails. The sticky review bar still hides while a text field has focus and respects the safe area. Confirmation
is a charcoal panel that says a quote request is not a confirmed appointment; demo shows "Demonstration · fictional local
test data", staging "Staging test", live shows the reference number. Principal action is deep teal.

**Manager.** Charcoal header and (desktop) sidebar, ivory content, deep-teal actions, magenta only as the wordmark rule
and badges. The typographic wordmark mirrors the site header and is used until the logo is approved. Statuses carry an
icon and a label (New, Contacted, Quote provided, Appointment agreed, Completed, Closed). Home shows only counts derived
from records. Phone order: new inquiries, follow-ups, follow-ups due, search, add customer or partner, recent activity,
website, Growth Toolkit, notifications and settings. Search never puts customer text in the address: Home links to
`/manager/inquiries/#search`, which focuses the box.

## Media framing and video

- `Photo` has `fit="cover"` (default, fixed frames: hero, About, service, partnership), `fit="natural"` (gallery tiles) and
  `fit="contain"` (the larger viewer). Natural tiles take their shape from the media manifest (`w`, `h`) clamped to 2:3 ..
  16:9 (`tileLayout`), so ordinary portrait and landscape photos show uncropped; only extreme panoramas or tall photos
  sit whole in a plain `stone` frame (no blur layer). A tile is never wider than the photo's own pixels. Unknown size:
  4:5 cover. The tile reserves its aspect-ratio box, so there is no layout shift. Our Work uses CSS columns (masonry,
  consistent gutters); Home keeps its staggered `Reveal` strip.
- `imageSrcSet` lists every manifest variant (480, 800, 1280, 1600 ...).
- `ClickToPlayVideo` (`components/site`): poster button with a play badge, mounts a `<video controls playsInline
preload="none" autoPlay>` only after the tap. Renders nothing if the clip is not in the video manifest, not
  publishable, or rejected (and has no poster). Never autoplays. `PlayBadge` is static. Our Work tiles with a valid clip show the badge; the viewer shows the player.
- `MediaNotices` and `GalleryCapacity` (`components/manager`) on Manager > My website: capacity line always, notices only when something needs action (nothing when clean), using the existing tokens.

## Public visual direction (December 2026)

Applies to public pages (`<main class="public">`). The Manager shares the look at app density (below).

- **Type:** Barlow Condensed 800 capitals for page and section headlines (`h-display`, `h-section`); Inter for everything else. Short labels get a teal-to-magenta dash.
- **Rhythm:** charcoal page tops (`under-header ink-glow`), then alternating light and charcoal bands. Sections breathe 60px on phones, up to 112px on desktop.
- **Surfaces:** large radius (24px cards, pill buttons), no hairline boxes; a soft ring plus deep shadow (`shadow-soft`, `shadow-lift`).
- **Photos:** photo first, with the name laid over a charcoal fade. Small uploads are shown small (narrow portrait tiles), never full width.
- **Header:** one floating charcoal bar with the brand logo; page tops run underneath it (`--header-h`).
- **Colour:** bright teal is the action on charcoal, deep teal on light; magenta only in the logo, dash and a faint glow.
- **Motion:** hero lines rise once, the hero photo drifts on scroll, section headings settle in, cards lift on hover. All off under reduced motion.

## Manager visual language (December 2026)

Same family as the public site, sized for one hand on a phone. Scoped by `.manager` (and `.manager-sheet` for sheets) in `styles.css`.

- **Shell:** floating charcoal header bar; docked charcoal tab bar with rounded top corners.
- **Titles:** `page-title` (Barlow 800 capitals with the teal-to-magenta dash) for screen names; customer and partner names stay sentence case.
- **Cards:** 20px radius and the soft shadow instead of hairline boxes; a short inner stripe marks quote (teal) or partnership and community (magenta).
- **Home:** greeting on `ink-glow`, then "Needs your attention" rows with tinted icon tiles.
- **Motion:** first list rows rise once (`stagger`), cards give on press (`card-press`); both off under reduced motion.
