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

## Amendment requirements folded in

- Static-first: no server functions or server routes; customer routes prerendered to crawlable HTML so the build can be exported to Cloudflare Pages and run without Lovable.
- Logo: one central logo setting. Default is the text wordmark; the uploaded mascot logo can be switched on as a temporary asset if you confirm permission. Header/footer sized for its landscape proportions.
- Homepage: editorial split hero (~45% copy / 55% photo), quote action in the first mobile viewport, photography-led services, deliberate dark/light transitions.
- Cohesive illustrative photo set (everyday trucks/SUVs, driveway foam washing, interiors, pet hair), no image of Bob, all logged in the asset register.
- Complete `.pages.yml` grouped as Photos & Logo, Services & Prices (quote / starting / fixed price, visibility, order), Business Information (incl. editable hours, booking link), Special Offers (visibility, expiry).
- Every contact action site-wide (header, mobile bar, footer phone/email, quote, partnership) routes through demo mode.
- Content resilience checks (hidden/added services, long names, missing prices, empty gallery, incomplete pairs, no logo, announcement off), then content restored.
- Browser checks at 320, 375, 390, 430, 768, 1024, 1440, 1920 px on all routes; keyboard, FAQ, gallery, quote validation, preselection and partnership flows. Final report lists only tests actually run.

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

## Final clarifications

- Verify the exported static build runs with no persistent server, Lovable services or proprietary runtime (served from a plain static file server).
- Owner-replaceable images live in `public/uploads/` (demo images in `public/demo-assets/`), referenced by path from content JSON — no source imports needed for new photos.
- Self-hosted Barlow Condensed and Inter font files (OFL) in `public/fonts/`.
- Docs: `docs/DEPLOYMENT.md` (Cloudflare Pages), `docs/CONTENT-GUIDE.md` (Pages CMS editing), `docs/OWNERSHIP.md` (client-owned accounts), plus the asset register.
- Extra care on photo consistency, typography, section transitions, service presentation and the full mobile journey; quote action visible in the first mobile screen.
