# Bob's Mobile Detail: real toolkit pack

`pack.json` is the REAL pack: researched prospects (public-source facts, but outreach strategy) plus
the shared wording. The static site bundle is PUBLIC, so this file must never be imported by any
`src/` module. `src/test/toolkit-privacy.test.ts` fails if it is, or if a real prospect name/phone
appears in app code. The app imports only the fictional `sample-pack.ts`.

## What the lead wires

1. Serve `pack.json` from the Worker owner endpoint `GET /api/owner/toolkit` (owner-only behind
   Cloudflare Access or the staging session, `Cache-Control: no-store`). For example, copy it to
   `worker/toolkit-packs/bobs-mobile-detail.json` and import it in the Worker. The browser loader
   (`../../source.ts` `loadToolkitPack`) fetches that path with credentials and validates it with
   `toolkitPackSchema`, so the Worker only needs to return the JSON as-is.
2. Add `/manager/growth` to `vite.config.ts` `pages` and a link from More.
3. Pass `onConvert` to `ToolkitApp` to create a partnership record from the `PartnershipSeed`.

## Regenerating

`pack.json` = `detailingContent` (shared wording) + Bob's business facts + researched prospects:

```
npx jiti src/features/toolkit/clients/bobs-mobile-detail/build-pack.ts path/to/prospects.json
```

Where sources disagreed on a phone number the pack leaves `publicPhone` null and keeps the conflict
in `phoneNote`, so a conflicting number is never auto-filled into a call link or a partnership
record. Prices are shown only as "[confirm price: staging price, owner approval pending]".
`partnershipsUrl` and `reviewUrl` are empty until the owner supplies them; the placeholders stay
visible in messages.
