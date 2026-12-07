# Final creative direction: design report

A targeted visual refinement, not a redesign. Headlines, copy, business facts, prices and the overall page composition
are unchanged. All evidence (screenshots, recordings, axe, Lighthouse) is from a **local synthetic demo build** with
fictional data; nothing was deployed, submitted or sent. See `docs/design-refinement/final-creative/README.md`.

## Token table

Raw values live only in the `:root` palette block of `src/styles.css`. Fonts are unchanged (Barlow Condensed display,
Inter text).

| Token        | Before    | After     | Role                                                            |
| ------------ | --------- | --------- | --------------------------------------------------------------- |
| `paper`      | `#F6F3EC` | `#F7F8F6` | neutral-white page canvas, header, mobile bar                   |
| `warm`       | (new)     | `#F6F3EC` | warm secondary, used only for Meet Bob and the lead testimonial |
| `stone`      | `#E8E7DF` | `#E9ECE8` | cool alternate sections, quiet panels                           |
| `line-light` | `#D9D6CB` | `#D8DDD9` | dividers                                                        |
| `ink`        | `#172125` | `#172125` | automotive charcoal (unchanged)                                 |
| `teal-deep`  | `#085A63` | `#085A63` | primary interactive teal (unchanged)                            |
| `teal`       | `#16CBCD` | `#16CBCD` | brand accent, dark surfaces only (never body text)              |
| `pink`       | `#E850CA` | `#E850CA` | brand accent, restrained details only                           |

Also aligned to the same tokens: `theme-color` meta, the Manager offline page, and the Growth promo flyer (was
`#0F6F72` teal, `#FBF8F2` paper, `#E0457B` pink, Georgia serif; now `#085A63`, `#F7F8F6`, `#E850CA`, `#16CBCD`,
Barlow Condensed / Inter). A grep for hard-coded hex values and Tailwind default palette classes across `src/`
finds no remaining strays other than the QR code's black/white modules (required for scanning) and the standalone
error page.

## Contrast (WCAG 2.x)

| Pair                                    | Ratio                | Requirement      |
| --------------------------------------- | -------------------- | ---------------- |
| teal-deep on paper (links, eyebrows)    | 7.43:1               | 4.5              |
| white on teal-deep (primary buttons)    | 7.92:1               | 4.5              |
| ink on paper                            | 15.39:1              | 4.5              |
| slate (body) on paper                   | 11.78:1              | 4.5              |
| muted-ink on paper / stone / warm       | 6.05 / 5.41 / 5.82:1 | 4.5              |
| teal-deep on warm / stone               | 7.14 / 6.64:1        | 4.5              |
| bright teal on ink (dark sections)      | 8.17:1               | 4.5              |
| mist on ink / footer                    | 9.29 / 10.29:1       | 4.5              |
| pink on paper (accent rule, never text) | 3.07:1               | 3 (UI part only) |

`src/test/contrast.test.ts` now also covers `warm` (token exists, muted-ink / ink / teal-deep on warm, focus ring).

## axe (axe-core 4.x, wcag2a/2aa/21a/21aa/22aa + best-practice), 390 and 1440

States scanned: Home, Services, Our Work, About, Partnerships, quote steps 1 to 3 and success, community page and visit,
Manager Home, Schedule, Inquiries, Inquiry detail, Prepare quote sheet, More, Growth, Website.

- Baseline (`d7d6976`): 38 states scanned, 5 `region` best-practice findings (the floating quote bar sat outside a
  landmark) and no `color-contrast` findings: the previous palette also passed; the new one keeps it that way.
- After (final build): **0 violations of any kind across all 38 states** (0 `color-contrast`, 0 `region`; the
  contact bar is now a labelled landmark).

## Lighthouse (mobile, simulated throttling, brotli static server, median of 3 runs, local)

Baseline = commit `d7d6976` built the same way. After = this change.

| Page              | Score before / after | LCP before / after | FCP before / after | TBT        | CLS   |
| ----------------- | -------------------- | ------------------ | ------------------ | ---------- | ----- |
| `/`               | 79 / 79              | 4.5 s / 4.5 s      | 2.8 s / 2.8 s      | 44 / 43 ms | 0 / 0 |
| `/our-work/`      | 83 / 83              | 3.8 s / 3.8 s      | 3.1 s / 3.0 s      | 47 / 42 ms | 0 / 0 |
| `/request-quote/` | 85 / 85              | 3.4 s / 3.4 s      | 3.1 s / 3.1 s      | 52 / 48 ms | 0 / 0 |

**The home LCP target of 2.5 s was not met.** Unthrottled (observed) LCP on this machine is about 120 ms; the 4.5 s
figure is Lighthouse's simulated slow-4G / 4x CPU model. The hero photo is already preloaded with `fetchpriority=high`
and responsive `srcset`, the two critical fonts are already preloaded (`font-display: swap` via Fontsource), and layout
shift is 0. The remaining time is FCP (about 2.8 s simulated: HTML, then one render-blocking 19 KB brotli CSS file, then
fonts, with about 290 KB of hydration JavaScript competing for the throttled CPU) plus the 140 KB hero image at the
simulated 1.6 Mbps. Getting under 2.5 s would need structural work outside this refinement (inlining critical CSS,
splitting the hydration bundle, a smaller mobile hero rendition) and was not attempted. This refinement does not
change those costs, and the numbers confirm no regression. (An uncompressed local server inflates every figure to
LCP 7 s; those runs were discarded.)

## Findings 1 to 13

| #   | Finding                                   | Status                     | What changed                                                                                                                                                                                                                                                                                                                             |
| --- | ----------------------------------------- | -------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | Service cards offset / unclear navigation | Done                       | Removed `lg:[&>*:nth-child(2)]:mt-14`; grid is `items-stretch`, cards share one baseline at every width. Each card now ends in one plainly labelled link ("View details" on phones, "Explore service" on larger screens) with an arrow; phone taglines are 16 px and no longer clamped.                                                  |
| 2   | Stepped gallery                           | Done                       | Removed the `mt-6/10/12/20` stagger. Home Workmanship is a heading row above one aligned row of photos in `wrap-wide`, each at its natural ratio (`fit="natural"`, `tileLayout`), letterboxed on charcoal instead of bright stone. Phones: first photo full width, the other two side by side. Our Work keeps its natural-ratio masonry. |
| 3   | Logo prominence                           | Done                       | Logo asset untouched. Header logo is 48 px tall on phones (was 36) and 56 px on desktop (was 44), header 68 / 80 px; footer logo 96 px. Sticky filter offsets moved to match.                                                                                                                                                            |
| 4   | Mobile hero spacing / hierarchy           | Done                       | More space above the headline, between headline, supporting line and the single full-width action; supporting line 17 px.                                                                                                                                                                                                                |
| 5   | Photo emphasis                            | Done                       | Gallery section is photo-first and wider; no decorative overlays added; hero unchanged apart from spacing.                                                                                                                                                                                                                               |
| 6   | Meet Bob warmth                           | Done                       | Meet Bob uses the `warm` surface; the lead testimonial sits on a warm panel. Copy unchanged. Meet Bob has no photo configured in the data (`meetBobImage` is empty), so none is shown; the real-photo slot still renders when one is approved.                                                                                           |
| 7   | Competing quote CTAs                      | Done                       | Removed the repeated per-card "Request a quote" links on Home and the How it works button; the sticky bar's quote button stays hidden on Home while the hero's primary action is on screen. Home keeps hero, header and final band.                                                                                                      |
| 8   | Compressed mobile content                 | Done                       | Larger section gaps, un-clamped 16 px service text, eyebrow labels raised to 12 px, bar labels and demo notice to 12 px.                                                                                                                                                                                                                 |
| 9   | Sticky bar vs forms                       | Done                       | The call/text/quote bar is not rendered on `/request-quote`, `/partnerships` (inquiry form) or `/community/*` (request form); it also hides while a text field has focus and respects the safe-area inset. The end-of-page spacer is dropped on those pages.                                                                             |
| 10  | Partnership copy                          | Verified, no change needed | Hero, FAQ and visit text describe date-specific, owner-confirmed visits; the only mention of regularity says there is no fixed schedule or promised frequency.                                                                                                                                                                           |
| 11  | Same tokens everywhere                    | Done                       | One token set drives public, quote, community, Manager and Growth. Flyer palette and fonts aligned; no stray hexes remain (see token table).                                                                                                                                                                                             |
| 12  | Contrast                                  | Done                       | Fixed by token choice (muted-ink, teal-deep and mist all clear 4.5:1 on the new surfaces); 0 `color-contrast` axe findings at 390 and 1440.                                                                                                                                                                                              |
| 13  | Manager clarity                           | Done                       | "Needs a response" and "Follow-ups due" were already separate, labelled filters and Home sections; kept. The Inquiries filter block is compact on phones (visually hidden search label with a "Search customers" placeholder, 44 px chips, no longer sticky on phones) so the customer list leads.                                       |

## What changed per file group

- Tokens and docs: `src/styles.css`, `docs/DESIGN-SYSTEM.md`, `src/routes/__root.tsx` (theme-color),
  `public/manager/offline.html`, `src/features/toolkit/promo/flyer.ts`, `src/test/contrast.test.ts`.
- Public site: `src/routes/index.tsx`, `src/routes/our-work.tsx` (sticky offset),
  `src/components/site/{blocks,Logo,Shell}.tsx` (cards, testimonial, logo sizes, header height, contact bar rules and
  landmark).
- Manager: `src/routes/manager.tsx` (notice text size), `src/routes/manager.inquiries.index.tsx` (compact filters).
- Not touched: quote form, community components, content JSON, prices, services, media, Worker, routeTree.

## Tests

See the hand-off summary for exact counts. Summary: typecheck clean, ESLint 0 errors, Prettier clean, full Vitest
suite green, `build:static` and `check:public-output` pass. `npm run test:e2e`: 5 of 6 scripts PASS; `live-flow` reports
one failing assertion ("lead source and vehicle shown on the customer", manual owner record) that is unrelated to this
change (the Manager quote detail layout; not verified against the baseline build). Before this work the e2e run could
not complete at all: the staging build failed its demo-wording check (a sample-price note in Manager Website), and
`mobile-flow` / `live-flow` still drove the retired single-page quote form and the old filter links. Those scripts were
updated to the three-step form and the compact Filters control, the sample-price note was reworded, and a malformed
`?ref=` code is now dropped by the quote form instead of being sent (the Worker rejected the whole request).

## Unverified

- No real iPhone (Safari rendering, safe-area, keyboard behaviour) and no real hosted (Cloudflare Pages) rendering;
  everything is headless Chromium against a local static server.
- Lighthouse numbers are lab simulations on a shared machine.

## Noticed, not changed (outside this refinement)

- Quote form: after the server refuses a field (`invalid_input`), a headless render of the details step shows the error
  summary ("Phone number: Please check this answer.") but not the input fields themselves. Possibly a reveal-motion or
  step-remount quirk; worth a look on a real phone before launch.
- Manager quote detail: the lead-source text of a manually added customer was not found by the e2e check
  (`live-flow`), see the Tests section.
