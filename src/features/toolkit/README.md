# Grow My Business toolkit (reusable engine)

Private owner toolkit: researched prospects, outreach messages, an AI-assistant prompt, proposal,
service-day checklist, flyer text, objection guide and a profitability calculator. Nothing is ever
sent automatically: copy buttons write to the clipboard and `mailto:`/`tel:` links open the owner's
own apps.

## Layout

- `types.ts`: the `ToolkitPack` schema (zod). The only contract between content and engine.
- `fill.ts`, `prompt.ts`, `calculator.ts`: pure engine (`fillTemplate`, `buildPrompt`, `runCalculator`).
- `ui/`: reusable components (`ToolkitApp` takes a `pack` and an optional `onConvert`).
- `source.ts`: `loadToolkitPack()`. Demo returns `sample-pack.ts` (fictional). Live/staging fetches
  `GET /api/owner/toolkit` with credentials, no-store, and validates it.
- `content/mobile-detailing.ts`: industry wording shared by packs (placeholders only).
- `clients/<client>/`: one folder per client (see its README).

## Privacy rule

The public bundle must contain no real prospect research or outreach strategy. The real pack is a
JSON file that is NOT imported by `src/`; the Worker serves it behind owner authentication.
`src/test/toolkit-privacy.test.ts` enforces this.

## New client or industry

1. Copy `clients/bobs-mobile-detail/` to `clients/<new-client>/` and edit `build-pack.ts`: business
   facts (name, owner, phone, email, service area, services with prices only if confirmed).
2. Use `content/mobile-detailing.ts` as-is, or copy it to `content/<industry>.ts` and rewrite the
   prompt, templates, objections, proposal, checklist, flyers and guide for that industry. Keep the
   `{{placeholders}}` (`ownerName`, `businessName`, `phone`, `email`, `serviceArea`, `managerName`,
   `propertyName`, `city`, `partnershipsUrl`, `customerName`, `appointmentDate`, ...) and
   `[confirm: …]` markers for anything unverified. Never assert insurance, licences, guarantees or
   prices that are not confirmed.
3. Provide prospects in the `Prospect` shape: public facts with source links, assumptions kept
   separate, no private notes in anything that reaches a prompt. If sources conflict on a phone
   number set `publicPhone` to null and describe it in `phoneNote`.
4. Run the build script to write `clients/<new-client>/pack.json`, keep it out of `src/` imports,
   and have the client's Worker serve it from `/api/owner/toolkit`.
5. Update the demo `sample-pack.ts` only if the demo should show the new industry (fictional data).
