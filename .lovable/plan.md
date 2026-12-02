# Bob's Mobile Detail Service — Demonstration Website

Build the full private demonstration site described in the Master Implementation Directive v1.0, using the uploaded reference screenshots for layout cues only (split heroes, numbered how-it-works, sticky mobile contact bar, quote builder). No backend, no accounts, no real outbound contact.

## Creative direction
"Professional Car Care With Personality": black/charcoal foundations, signature teal (#16CBCD) actions, restrained pink (#E850CA) accents, warm paper (#F6F3EC) content sections. Barlow Condensed display + Inter body. One understated bubble-cluster motif used sparingly (hero, section transitions, final CTA). Text wordmark "BOB'S / MOBILE DETAIL" by default; the uploaded mascot logo is treated as a reference only until permission is confirmed.

## Pages
1. `/` Home — hero ("Life gets messy. Your car doesn't have to."), trust strip, services overview, customer-problem feature (pet hair, spills, stains), gallery preview, how it works, historical feedback (4.8 from 19 reviews, observed Dec 2, 2026), service areas, partnership teaser, FAQ, final CTA.
2. `/services` — Exterior Shine, Thorough Clean, Interior Refresh, comparison, quote-based pricing explanation, customer concerns, CTA.
3. `/our-work` — labeled sample gallery plus two before/after comparison sliders (or labeled independent examples).
4. `/about` — business intro, Paulding & Cobb service areas, appointment info.
5. `/partnerships` — audiences, trial-day process, commercial FAQ, inquiry message builder.
6. `/request-quote` — 3 required fields (vehicle, concern, city/ZIP), collapsible optional details, live message preview, dynamic photo guidance, copy action with fallback, demo-only Text/Call previews, validation, reset, context from service links.
7. `/privacy` and a branded 404.

## Global shell
Sticky header with current-page state and "Get My Quote"; accessible mobile menu; persistent mobile Call | Text | Get a Quote bar (safe-area aware, demo previews); dark footer with contact, socials, areas, privacy, demo notice. Visible demo banner: "Private website demonstration — illustrative content and functionality."

## Safeguards
No invented prices, hours, certifications or claims. Every illustrative photo labeled "Sample imagery for website demonstration." All pages noindex; no sitemap, analytics or external contact actions.

## Technical details
- TanStack Start routes per page with per-route head() (title, description, noindex).
- Centralized JSON content in `src/content/` (business, services, gallery, comparisons, reviews, announcements, faq, partnerships) with stable service IDs; logo path field swaps the wordmark for an image automatically. `.pages.yml` added for future Pages CMS.
- `src/config/demo.ts` demo-mode flag (default on) gates contact actions and noindex.
- Design tokens in `src/styles.css` (oklch equivalents of the palette), fonts loaded via head links.
- Imagery: AI-generated illustrative photos (foam washing, interiors, driveway SUVs/trucks) stored as project assets, recorded in an asset register (`docs/asset-register.md`) as illustrative — no stock licensing is available here, which is reported as a limitation.
- Quote state kept in memory/sessionStorage only; message builder logic covered by small unit tests.
- No Lovable Cloud, database, auth or paid services.
