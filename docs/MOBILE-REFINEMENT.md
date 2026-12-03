# Mobile-first refinement

Same routes, content sources (`src/content/*.json`, Pages CMS), Worker/D1 and gates. No new backend or hosting.
Mobile composition applies below `sm` (640px); desktop (`lg`, 1024px+) keeps its original layout.
Before/after composites (left = before, right = after) are in `docs/mobile-refinement/`.

## Material layout changes
- **Home:** one integrated image-and-headline hero (single responsive image, gradient overlay), "Bob comes to you in {area}", full-width Get my quote; Call/Text moved to the sticky bar. Compact trust strip; services as a compact list; photos/reviews as swipe strips.
- **Services:** image-left compact cards with an expandable Details panel (description, best for, pricing note, inclusions). Prices still only when `pricesConfirmed`. Compare table is desktop-only.
- **Gallery:** two-column, consistent 4:5 crops, sticky horizontal filter chips, full-screen viewer with swipe and accessible prev/next, before/after labels. Approval safeguards unchanged.
- **About / Service areas:** photo first, grouped areas, extra copy hidden on phones.
- **Partnerships:** photo hero with audience chips, compact benefits, vertical numbered service-day process, grouped form with "Add more details (optional)" (values kept while collapsed).
- **Quote form:** groups Vehicle, Service and condition, Location, Appointment, Contact, Additional details; "Required" markers; calendar as a bottom sheet; sticky review action showing what is missing; input modes/autocomplete. Validation, submission, retry and idempotency are unchanged.
  - Note: the Appointment and Contact sections swapped order, which also applies on desktop.
- **Navigation:** 56px header with mascot and a labelled Menu button; full-screen menu; sticky Call / Text / Get a Quote bar (quote primary), safe-area aware, hidden while a text field is focused and on the quote page and Manager.
- **Business Manager:** compact header, pill-indicator tabs with new-inquiry badge, teal/pink quote-vs-partnership chips and accent borders, All/Quotes/Partnerships filter, status as radio chips (was a select), notifications first in More.
  - Manager desktop spacing and headings are also tighter.

## Performance (Lighthouse 12.8.2, mobile, simulated 4G, brotli static server, 2 runs)
| Page | Score before | Score after | LCP before → after | Transfer KB |
|---|---|---|---|---|
| Home | 73 / 72 | 78 / 78 | 5.8 → 4.7 s | 1014 → 779 |
| Services | 86 / 87 | 88 / 89 | 3.4 → 3.4 s | 434 → 437 |
| Our work | 83 / 81 | 85 / 83 | 3.8 → 3.9 s | 671 → 819* |
| Quote | 85 / 86 | 88 / 87 | 3.3 → 3.3 s | 373 → 376 |
| Partnerships | 83 / 73 | 84 / 84 | 3.8 → 3.8 s | 803 → 462 |

CLS is 0.000 on every page. Changes: 480w/800w WebP variants (`scripts/make-image-variants.py`, `src/lib/image-variants.json`), `srcset`/`sizes`, hero requested once, only the Latin font subsets (30 → 6 `@font-face`) with three preloads.
\*Our work loads more because the page now scrolls with a larger first image set; scores still improved. FCP stays near 2.7 s (render-blocking CSS under simulated slow 4G).

## Desktop preservation
At 1440 the home, services and partnerships sections match the original to within roughly 10-17px per section; remaining differences come from re-encoded image variants and CMS content merged since the baseline (announcement banner). Tablet (768) is intentionally tighter on home and partnerships.

## Tests
`npx vitest run`, `tsc`, ESLint, `e2e/live-flow.cjs` (live mode, real Worker + in-memory D1) and the new `e2e/mobile-flow.cjs` (first-screen CTA at 320-430, overflow 320-768, menu, bar behaviour, forms, calendar sheet, gallery viewer, Manager). axe found no violations after fixes.

## Cowork coordination
Workers Builds IS connected (by Cowork): pushing the engineering branch redeploys staging automatically. Apply any needed migration first (see `docs/MIGRATION-HANDOFF.md`).
