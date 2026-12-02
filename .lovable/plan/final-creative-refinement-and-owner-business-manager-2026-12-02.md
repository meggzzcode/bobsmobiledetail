# Final creative refinement and owner Business Manager

One coordinated pass over the existing site, plus a new owner-only Business Manager demo. Nothing is rebuilt from scratch; demo mode, static hosting and editable content files stay as they are.

## Decisions carried over

- Bubbles stay removed (you asked for that earlier; the document allows removing them).
- "Starting at" prices stay ($75 / $125 / $175, marked as estimates). The document says "no demonstration prices", but your later request to show them wins until Bob's real prices arrive.
- Text wordmark stays; the mascot logo remains switchable from the content manager.
- Partnerships page already matches most of the new copy; only the differences below get applied.

## Public website

**Homepage**

- Hero: shorten the tall desktop photo so the headline dominates; on phones, put the headline, one line of explanation and "Get my quote" before the photo.
- Replace "Call or text" with separate Call and Text buttons.
- Lighter trust strip: rating with its date, mobile service, local area, by appointment.
- Service cards: same height, with a "Focus" line, a "Best for" line and a button that opens the quote form with that service chosen.
- Pet-hair and back-seat sections become one story about everyday messes, sharing one background and layout rhythm.
- Gallery preview: layouts for one, two or three-plus photos with no empty gaps; clear "Sample image" labels.
- Before/after: clearer Before and After labels, a bigger handle, touch and keyboard checks.
- How it works: your new three steps, a calendar/info icon instead of the shield, and a "Request my quote" button.
- Service areas: a simpler written list instead of the boxes, with the city/ZIP note.
- Partnership teaser: your new heading and copy.
- FAQ answers updated to describe the new quote form and preferred appointment.

**Services page**: a side-by-side comparison of focus, best-for and starting price; a "Help me choose" button; links for pet hair, stains, interior and exterior; still works if services are hidden or reordered.

**Our Work**: clearer selected filter, previous/next arrows and keyboard support in the photo viewer, a "Request this service" link on matching photos, and a tidy message when a category is empty.

**About & Areas**: warmer local wording without invented history; a marked space for Bob's photo and introduction; appointment details easy to find.

**Partnerships**

- Hero: "A cleaner ride. A better community experience." plus the new supporting copy.
- Three benefits exactly as written; the four steps updated to the "residents or employees" wording.
- FAQ adds vendor requirements, work areas, wastewater, scheduling and recurring arrangements.
- Inquiry form: required name, community/business, phone, email and city; optional property type, timeframe, estimated interest and notes. Same look as the quote form.

**Shared**: header, footer and mobile contact bar checked for the current-page highlight, separate Call and Text, and no link to the owner area. Spacing, buttons and image corners made consistent.

## Quote form

- Keep the four sections and the calendar. Add Morning / Afternoon / Late afternoon / Flexible choices, a way to clear the date and time, the "preferred details" notice, and a recurring-service option that starts unticked.
- Make "Request my quote" the main button. Show states for submitting, failed with retry, and success.
- Confirmation: "Your quote request is ready." / "This is a website demonstration. Your request has not been sent." with a short summary and Return home. The real-site wording is prepared but hidden while demo mode is on.
- Keep the photo suggestions short.

## Owner Business Manager (new, demo only)

An app-style area at `/manager`, not linked from the public site. It shows a banner saying it is a demo and not protected, uses only fictional sample inquiries, and is marked noindex.

```text
Home | Inquiries | Website | More
```

- **Home**: "BOB'S / BUSINESS MANAGER" header with a bell icon, counts of new and awaiting-follow-up inquiries, recent inquiries, View all, and shortcuts.
- **Inquiries**: All / New / Awaiting follow-up / Closed filters; quote and partnership requests look different; empty state.
- **Inquiry detail**: every field; Call, Text and Email open the existing demo preview; a status picker (New → Closed) and private notes that live only on screen.
- **Website**: View my website, and four cards for Photos & Logo, Services & Prices, Business Information and Special Offers that explain the future content-editor links.
- **More**: growth toolkit cards (labelled "coming later"), notification preview and pretend settings (no real permission request), and a five-step setup/help guide.

## Connected demo journey

- Sending a quote or partnership inquiry while in demo mode adds a sample inquiry to the top of the owner inbox. It is marked New, raises the Home count, opens its own detail page and shows a pop-up "New detailing quote request" notice inside the Business Manager.
- Contact details in that copy are swapped for fictional ones; vehicle, service, location and appointment preferences are kept. Nothing is saved to the browser or sent anywhere, and a page reload clears it.
- Status changes and notes stay consistent while moving between owner screens during the visit.
- Prices are labelled "provisional demo pricing, pending Bob's confirmation" and stay editable.
- Website tab leads with a big "Edit my website" button (shows a demo notice; no editor connected yet).

## Checks

Every page and owner screen at 320, 375, 390, 430, 768, 1024, 1440 and 1920 px, plus every journey listed in section 28. Then the final report with screenshots.

## Technical details

- New routes `src/routes/manager.tsx` (layout with bottom tabs) plus `manager.index`, `manager.inquiries.index`, `manager.inquiries.$id`, `manager.website` and `manager.more`. All prerendered via `vite.config.ts` `pages`; detail pages for each sample id. Owner pages get `noindex`.
- An in-memory store `src/features/manager/store.ts` (useSyncExternalStore, no browser storage) holds sample inquiries, statuses, notes and notifications; the demo submitter calls `addDemoInquiry()` with fictional contact details. Sample data in `src/features/manager/sample-inquiries.ts`, typed by an `Inquiry` interface (a union of quote and partnership) behind an `inquirySource` function that later becomes the real data fetch. Status and notes live in React state only.
- New content fields (how-it-works steps, teaser, confirmation copy, time windows, partnership benefits/FAQ/form options) go in `src/content/*.json` and are mirrored in `.pages.yml`.
- Partnership payload extended in `src/features/quote/message.ts`; tests updated. The submitter gains `submitting`/`error` states through the existing `quoteSubmitter`.
- AGENTS.md gets rules for the manager area (sample data only, kept out of public navigation, replaceable data interface).
- No new dependencies, no backend.
