# Growth (reusable engine)

Private owner area that helps the business find partners, work with them, promote agreed opportunities and
turn that into customers. Nothing is ever sent automatically: copy and share buttons use the clipboard or the
phone's share sheet, and call/email links open the owner's own apps. Owner-initiated only.

Screens: `/manager/growth` (exactly three sections: My partnerships, Find new partners, Promote your business),
`/manager/partners/$id` (partnership workspace), `/manager/visits/new/$partnerId` (arrange a visit) and
`/manager/visits/$id` (visit review). UI lives in `src/components/growth/`.

## Layout

- `types.ts`: the `ToolkitPack` schema (zod). The only contract between content and engine.
- `fill.ts`: `{{placeholder}}` filling. `stages.ts`: which messages fit which partnership stage (first contact,
  follow-up, conversation, working together, reconnect), plus customer review/referral messages.
- `prospects.ts`: how a researched prospect is shown, partner categories and public search links, and
  `newPartnerInput` (an organization name is all that is needed to add a potential partner).
- `growth-model.ts`: pure facts from real visits (needs attention, buckets, recorded results, next action).
- `visit-plan.ts`: the "Arrange a visit" form rules (deadline before the visit, buffer/setup/packing limits,
  "arrange another" defaults). The server applies the same rules again.
- `promo/`: `qr.ts` (self-contained QR encoder, byte mode, level M, versions 1-10, tested), `links.ts` (public
  origin rules), `wording.ts` (state-aware announcements), `flyer.ts` (SVG flyer, PNG rendering).
- `source.ts`: `loadToolkitPack()`. Demo returns `sample-pack.ts` (fictional). Live/staging fetches
  `GET /api/owner/toolkit` with credentials, no-store, and validates it (unknown old fields are ignored).
- `content/mobile-detailing.ts`: industry wording shared by packs (placeholders only).
- `clients/<client>/`: one folder per client (see its README).

## Removed (do not re-add)

AI prompt / ChatGPT prompt generator, profitability and earnings-per-hour calculators (and any "worthwhile",
viability or minimum-participation wording), indefinite resident-interest collection, recurring or "Friday
series" concepts, and automatic reminder/confirmation messaging. Old packs that still carry `promptTemplate`,
`guide` or `calculatorDefaults` load fine; those fields are dropped. `src/test/growth-removal.test.ts` enforces it.

## Rules worth keeping

- Prospects are researched possibilities: never say anyone is interested, contacted or qualified, and never
  pre-select a disputed phone number (`publicPhone` null + `phoneNote`).
- The real prospect pack stays out of the public bundle (`src/test/toolkit-privacy.test.ts`).
- Community features appear only for partnerships where community visits are enabled.
- Promotion links use `VITE_SITE_URL`. A missing or staging/preview address is marked "Preview link (not final)"
  and print/download of flyers is not offered; QR codes are drawn only for a final link.
- Money shown is only what the owner recorded on completed jobs. Nothing is projected.

## New client or industry

1. Copy `clients/bobs-mobile-detail/` to `clients/<new-client>/` and edit `build-pack.ts`: business
   facts (name, owner, phone, email, service area, services with prices only if confirmed).
2. Use `content/mobile-detailing.ts` as-is, or copy it to `content/<industry>.ts` and rewrite the
   templates, FAQ answers, proposal, checklist and handouts for that industry. Keep the
   `{{placeholders}}` (`ownerName`, `businessName`, `phone`, `email`, `serviceArea`, `managerName`,
   `propertyName`, `city`, `partnershipsUrl`, `customerName`, `appointmentDate`, ...) and
   `[confirm: …]` markers for anything unverified. Never assert insurance, licences, guarantees or
   prices that are not confirmed.
3. Provide prospects in the `Prospect` shape: public facts with source links, assumptions kept
   separate, no private notes in anything that reaches a message. If sources conflict on a phone
   number set `publicPhone` to null and describe it in `phoneNote`.
4. Run the build script to write `clients/<new-client>/pack.json`, keep it out of `src/` imports,
   and have the client's Worker serve it from `/api/owner/toolkit`.
5. Update the demo `sample-pack.ts` only if the demo should show the new industry (fictional data).
