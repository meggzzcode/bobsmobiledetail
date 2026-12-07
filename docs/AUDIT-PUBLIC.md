# Public pages: final product-quality audit

Scope: public marketing pages and site shell (Home, Services, Our Work, Partnerships, quote-route shell,
404). Method: demo build at 390, 360 and 1440 px (Playwright screenshots), code review, axe-core at 390
and 1440 on every touched page (zero violations before and after, 404 included after a landmark fix).
Targeted corrections only: no redesign, no new copy facts, no new palette.

Classification: D = defect, U = usability weakness (both fixed), S = subjective preference, B = missing
business info, H = hosted-unverified (not changed).

## Findings

| # | Area | Finding | Class | Status |
|---|------|---------|-------|--------|
| 1 | Home workmanship | Low-resolution photos (about 225 to 297 px wide) floated inside wide dark frames; the lead photo had side bars | D | Fixed: frames removed, each photo shown at its own proportions and never wider than its pixels, on one aligned row; text and link beside it from xl |
| 2 | Header logo | Mobile logo 48 px tall (about 95 px wide): small for the brand mark | U | Fixed: 56 px mobile, 64 px desktop; intrinsic width/height added (no layout shift); asset untouched |
| 3 | Home services | No per-service quote action on the tiles | U | Fixed: "Get a quote" beside "View details" in the same row (`/request-quote/?service=<id>`); mobile height unchanged |
| 4 | Home services | Derived starting prices visible, estimate-labelled, never a final quote | OK | Verified, unchanged |
| 5 | Thorough Clean image | Depicts a rear seat (interior) | B | Kept: it is the gallery's own thorough-clean photo and fits "interior with extra attention". See content dependencies |
| 6 | Service wording | Three services are distinguishable by the existing focus line (Exterior / Interior / Interior with extra attention), best-for and tagline | S | No copy invented; no change |
| 7 | Reviews heading | "What customers have appreciated." | S | Changed to "What customers say."; excerpts stay labelled historical |
| 8 | Meet Bob | Plain text beside the area list | U | Presented as an ivory-section card with a deep-teal rule; text unchanged; no person image |
| 9 | Footer (phones) | Service area appeared three times (description, appointment line, service-area line) | U | Fixed: on phones the appointment and service-area lines are hidden (description already says appointment-based and the counties); desktop unchanged. Navigation, tel/sms/mailto, Instagram, Facebook, privacy, demo/staging notice kept |
| 10 | Services page | The one-sentence description sat behind a "Details" toggle, so every card needed a tap | U | Fixed: description always visible; the toggle ("What's included") appears only when inclusions or a price note exist |
| 11 | Services page | Phone comparison was three accordions repeating what each card already shows | U | Fixed: static compact list (focus, best for, price, request link); desktop table unchanged |
| 12 | Services page | In-page nav unlabelled | U | Fixed: "Jump to" label; targets already have `scroll-mt`/`scroll-padding` below the sticky header |
| 13 | Services page | Two near-identical quote promos (dark "short, simple form" panel and the closing banner) | U | Fixed: the duplicate button panel was merged into one sentence under the pricing heading; the closing "Help me choose" banner and the concern shortcuts remain |
| 14 | Our Work | Viewer: Radix dialog (focus trap and return, Escape, arrows, swipe), 12 photos + 2 videos limits, no "recent" claim, demo caption only in demo | OK | Verified. Filler line "Photos keep their natural shape" removed (S) |
| 15 | Partnerships | Headline kept; model is date-specific and owner-controlled, "no fixed schedule or promised frequency", "Is this an established program? No", staff do not manage bookings; no manager administration | OK | Verified. Links (#inquiry, call, email, privacy) resolve |
| 16 | Quote route | Full marketing footer on the task page | U | Fixed: compact footer (logo, Call Bob, Text Bob, back to website, copyright, privacy, demo/staging notice) |
| 17 | 404 | Static 404.html used off-palette colours (#0B0F14), no logo, no font, no landmark | D | Fixed: charcoal #172125, bright-teal accent, build's own Barlow/Inter, logo when it ships, notice only on non-production builds, `aside` landmark; SPA 404 reduced to Return home (primary) and Get a quote (secondary) |
| 18 | 404 status | HTTP status | OK | Pages emulator returns 404 for unknown paths (verified on :5300) |
| 19 | Hero | Existing demo image, labelled "Sample imagery"; 5:4 crop on phones, 16:9 tablet, fills column on desktop, no stretch | OK | Verified, loading mechanics untouched (performance agent) |
| 20 | Hosted behaviour | Cloudflare Pages `_headers`, real 404 status on the deployed domain, staging Worker 404 | H | Not verifiable locally |

## What changed (files)

- `src/routes/index.tsx` (workmanship layout, Meet Bob card), `src/components/site/blocks.tsx` (tile quote link),
  `src/components/site/Logo.tsx`, `src/components/site/Shell.tsx` (compact footer, mobile footer de-duplication),
  `src/routes/__root.tsx` (footer selection, 404 buttons), `src/routes/services.tsx`,
  `src/components/site/service-catalogue.tsx`, `src/routes/our-work.tsx`, `src/content/reviews.json`,
  `scripts/finalize-static.mjs` (404.html).
- Quote route shell: no change to `src/routes/request-quote.tsx`. The footer swap lives in
  `src/routes/__root.tsx`: the `isQuoteRoute` selector next to `isManager` and `<Footer compact={isQuoteRoute} />`.

## Content dependencies (owner action)

- Thorough Clean: an authentic photo that shows extra-attention detail work (hard-to-reach areas, built-up dirt).
- Meet Bob: an approved portrait and the owner's own biography, if wanted. Nothing was invented or generated.
- Upload approval: `/uploads/*` photos (and the logo) show in demo only; they appear in production once listed in
  `media.json` `approvedUploads`. Until then production uses the text wordmark and withheld images.
- Service inclusions and a confirmed price note: `inclusions` are empty, so only the description shows.

## Unverified

- Real device rendering (iOS Safari safe-area behaviour of the footer and mobile bar).
- Deployed Pages/Worker 404 status and headers.
- Production-environment visual pass (checked structurally: no demo/staging notice strings in the production build).
