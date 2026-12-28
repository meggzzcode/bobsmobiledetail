# Vehicle-specific quote pricing (Phase 1: pricing core, Worker, database)

Contract for the public quote form and the owner Manager. Everything here is fictional until the owner supplies real business inputs (see "Outstanding business inputs"). Nothing in this phase is deployed, migrated remotely or enabled.

## 1. Architecture in one page

```
services.json  extras.json  travel.json   (owner edits via Pages CMS; money is TEXT dollars)
        |  fillFile (scripts/content-shapes.mjs)            <- same code, site and Worker
        v
src/shared/pricing-content.ts  buildPricingConfig()  -> PricingConfig (INTEGER CENTS) + issues
        |                               |
        |  site: src/content/index.ts   |  Worker: worker/src/pricing.ts (bundled JSON)
        v                               v
 pricingConfig / pricingVersion     canonicalPricing(env) {config, version}
        |                               |
        +--- src/shared/pricing.ts (pure: estimate, validation, recommend, upgrade, mileage, version, snapshot)
```

- **One source of truth.** The three content files. There is no separately typed "starting price": the homepage card, services page, catalogue and quote form all show `startingPriceDisplay()` which derives "Starting at $X" as the lowest valid published price. The old single `price`/`priceMode` text still renders until a service has any per-vehicle entry, and is **never** used as a vehicle price.
- **Shared pure logic.** `src/shared/pricing.ts` has no I/O, clock or randomness. The browser, the demo and the Worker run identical code.
- **The Worker is authoritative.** It never uses a price from the browser. It recomputes from its bundled config, rejects impossible selections, and answers `pricing_changed` (storing nothing) when the customer's view is stale or its numbers do not match.
- **Snapshots are history.** Each website inquiry stores a versioned JSON snapshot of exactly what the customer saw. It is written once and never recomputed. The owner-prepared quote is a separate row; it never edits the snapshot.

### Price types (kept apart in the data)

| #   | Type                      | Where                              | Meaning                                            |
| --- | ------------------------- | ---------------------------------- | -------------------------------------------------- |
| 1   | Published starting price  | derived, `deriveStartingPrice`     | Public "Starting at"                               |
| 2   | Customer estimate         | `inquiries.pricing_snapshot`       | What the website showed (immutable)                |
| 3   | Owner quote               | `quotes.final_cents`               | What the owner tells the customer                  |
| 4   | Agreed appointment amount | `appointments.price_cents`         | Agreed/published snapshot; **not revenue**         |
| 5   | Actual completed amount   | `inquiries.completed_amount_cents` | The only revenue figure (existing rules unchanged) |

Money is integer cents everywhere. `null` means unknown; **unknown is never 0**, never a neighbouring vehicle's price, never multiplied.

## 2. Content files (Pages CMS)

`services.json` (per service, added fields): `prices` `{ samePrice, car|suv|truck|large-suv: {status, amount} }`, `customQuote`, `unavailable`, `hidePrice`, `upgradeTo`. `amount` is text dollars (`"125"`, `"$125.50"`; parsed by `dollarsToCents`, no floats; `"0"`, blank, `"1,250"`, 3 decimals are invalid and become unpriced, reported in `pricingIssues`). `status` is `priced | unpriced | unavailable` (blank = priced when an amount or `samePrice` exists). `samePrice` fills categories that have no price of their own; an explicit `unavailable`/`unpriced` wins over it. A service with no `prices` entry at all is "not configured": the legacy text may display. "other" vehicles are never priced.

Flags: `customQuote` (may be requested while unpriced for the vehicle; shipped `true` so today's services stay requestable), `unavailable` (listed but cannot be requested), `hidePrice` (hide this service's prices even when prices are confirmed; this is the per-service switch that is ANDed with the site-wide price policy, expressed as "hide" so a missing value is the safe-to-existing default), `upgradeTo` (stable id of the next package; no claim about inclusions).

`extras.json`: `{ extras: [{ id, name, description, active, amount, vehicleAmounts{car,suv,truck,large-suv}, appliesTo[], includedIn[] }] }`. Shipped empty. An extra is offered only when active, listed in `appliesTo` of the chosen service and not in its `includedIn` (so it is never offered or charged twice). With no package chosen, only extras with an empty `appliesTo` are offered.

`travel.json`: `policy` is exactly one of `confirm` (default and fallback) | `included` | `flat` (`flatAmount`) | `zip` (`zones[{name, zips[], amount|included}]`) | `mileage` (`perMileAmount`, `includedMiles`, `basis` one-way|round-trip). Unset, unknown or invalid (overlapping ZIPs, malformed ZIP, missing rate) degrades to `confirm` and reports an issue; it never guesses.

Sample matrix (`src/shared/pricing-sample.ts`): fictional 75/85/95/105, 125/145/150/175, 175/200/225/250 plus two sample extras, applied **only** when the build is demo/staging and only to services with no configured prices. Production never receives it (proved by `src/test/pricing-content.test.ts` and `worker/test/quote-pricing.test.ts`). Production `pricesConfirmed` stays `false`.

### Pages CMS: what is and is not verified

Checked against the official docs (pagescms.org/docs/configuration/fields): field options are `name, type, label, description, required, default, readonly, hidden, list, pattern, localized, options`; **there is no conditional/visibility option**. So the travel form shows every field with a description saying which policy uses it ("progressive disclosure" is not possible); the derived starting price is explained in the `prices` object's description (read-only text, not a field). `.pages.yml` is validated against the content files by `scripts/check-cms-config.mjs` and the cms tests. **Not verified:** that a hosted Pages CMS instance renders the nested `prices` object, the select fields or the regex patterns as intended, and how it serializes an untouched nested object (the tests simulate its omit-empty behaviour).

## 3. Shared module API (`src/shared/pricing.ts`)

Types: `PriceCategory`, `VehicleKey`, `CategoryPrice`, `ServicePrices`, `PricingService`, `PricingExtra`, `TravelPolicy`, `TravelZone`, `MileagePolicy`, `PricingConfig {services, extras, travel, showPrices, sample}`, `PricingSelection {vehicle, serviceId, extraIds, zip?, oneWayMiles?}`, `Estimate`, `EstimateLine`, `PricingSnapshot`, `EstimateSeen`.

| Function                                                      | Notes                                                                                                                                                                                                                                                                |
| ------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `dollarsToCents(text)` / `formatCents(c)`                     | integer parsing/formatting                                                                                                                                                                                                                                           |
| `deriveStartingPrice(service)`                                | `{cents, category} \| null` over priced categories only                                                                                                                                                                                                              |
| `startingPriceDisplay(config, service)`                       | `{kind: derived\|legacy\|quote, text}`; honours `showPrices` and `hidePrice`                                                                                                                                                                                         |
| `priceFor(service, vehicle, {showPrices?})`                   | `priced \| unpriced \| unavailable \| personalized`                                                                                                                                                                                                                  |
| `applicableExtras(config, serviceOrId)`                       | offered extras                                                                                                                                                                                                                                                       |
| `removeInvalidExtras(selection, config)`                      | `{selection, removed:[{id, reason}]}`; reasons `unknown, inactive, not_for_service, included_in_service, duplicate`                                                                                                                                                  |
| `validateSelection(config, selection)`                        | `SelectionProblem[]` (`vehicle_invalid, service_unknown, service_hidden, service_unavailable, vehicle_not_offered, service_needs_price, extra_invalid, zip_invalid`)                                                                                                 |
| `computeEstimate(config, selection)`                          | `{lines[], serviceCents\|null, extrasCents, travel{status: included\|fee\|to-confirm, cents?, label}, subtotalCents, totalCents\|null, complete, unknown[], pricesShown}`; never throws; unknown ids are `"service"`, `"extra:<id>"`, `"travel"`                     |
| `recommendService(concerns, services)` | `{serviceId, basis[], reason}`: a service's `scope` (parsed from its owner-editable Focus text: interior, exterior or both) is matched to the concern areas; one area picks a service of that scope; both areas pick a both-scope service, else `help-me-choose` ("Bob can recommend the right combination"); unsure, nothing conclusive or target hidden: `help-me-choose`. "everyday" carries no signal. Never claims inclusions |
| `nextTierUpgrade(config, serviceId, vehicle)` | `{fromId,toId,toName,fromCents,toCents,differenceCents} \| null`; only when linked via `upgradeTo`, both services visible/available, both prices known, the upgrade costs more, and it does not drop the current service's scope (an exterior service is never upgraded to an interior-only one) |
| `computeMileageFee({oneWayMiles, policy, override?, waive?})` | see rounding below                                                                                                                                                                                                                                                   |
| `travelFor(policy, {zip, oneWayMiles})`                       | one policy → `TravelResult`                                                                                                                                                                                                                                          |
| `pricingVersionOf(config)`                                    | `"p1-" + 14 hex`; covers ids, flags, per-vehicle prices, extras (id/active/prices/applies/included), travel, `showPrices`, `sample`; **not** names/descriptions. When prices are not shown no money is in it, so unpublished edits never move it                     |
| `buildSnapshot(config, selection, estimate, at)`              | the stored history record                                                                                                                                                                                                                                            |
| `publicPricingConfig(config)`                                 | strips every amount when prices are not shown (same version)                                                                                                                                                                                                         |

Mileage rounding: the distance counted is rounded **up** to a whole mile; round-trip counts 2 x the one-way distance, then rounds up (6.1 one-way = 13 miles round-trip). Only miles beyond `includedMiles` are charged (at or below the allowance = no fee). Precedence: `waive` (0) > `override` (owner's exact cents) > computed. Bad input returns `{ok:false, reason}`.

A subtotal is never a total: `totalCents` is `null` until every component is known; `complete` says so. In `zip` policy a well-formed ZIP outside every zone is `to-confirm` (not an error); a malformed ZIP is a validation error (`zip_invalid`). The public form never knows a driving distance, so `mileage` travel is `to-confirm` there.

## 4. Inquiry contract (`src/shared/inquiry.ts` `quoteSchema`)

Backward compatible (old forms still validate). New optional fields: `concerns[]` (`unsure` exclusive; old `concern` still accepted; at least one of the two), `conditionChoice` (`light|everyday|extra|unsure`), `serviceId` (stable id or `help-me-choose`), `extras[]` (ids), `street` (optional, 100 characters), `city` + `zip` (5 digits; `location` is composed `"<street>, <city> <zip>"` when absent and kept for old rows), `contactPreference` (`text|call|email`; default `email` when omitted), `additionalVehicle`, `pricingVersion`, `estimateSeen {subtotalCents, totalCents|null}` (mismatch detection only; **never trusted for price**). `email` is optional unless the preference is `email`; an absent email is stored as `""` (never a placeholder) and every owner path (search, history, dedup, CSV, contact buttons, push payloads which carry no customer data) treats `""` as "none".

A request is **pricing-aware** when it has any of `serviceId, extras, pricingVersion, estimateSeen, zip`; then `pricingVersion` is required. Requests without those fields (old forms, owner-added records) store no snapshot (`pricing: null`).

### Submission flow (`POST /api/inquiries`, unchanged envelope)

Gate order unchanged: `SUBMISSIONS_ENABLED` -> origin -> (staging sign-in) -> rate limit -> schema guard -> body -> Turnstile -> validation. Then, for a quote that is **not already stored** (a replay of a stored `submissionId` skips pricing so an honest retry returns its original reference even after a price change):

1. `validateSelection` against the Worker's config. If `pricingVersion` differs -> step 3 (a stale form gets the updated estimate rather than a bare error). Otherwise any problem -> `400 invalid_input` with `fields` (`serviceId`, `extras`, `zip`, `vehicle`, `pricingVersion`).
2. Recompute the estimate; if `estimateSeen` is present and differs from it -> step 3.
3. `409 {ok:false, error:{code:"pricing_changed", message}, pricing:{pricingVersion, estimate|null, removedExtras[], problems[]}}`. **Nothing is stored.** The client shows the new estimate and resubmits with the new `pricingVersion`/`estimateSeen` (same `submissionId`).
4. Store inquiry + `pricing_snapshot` in one insert; success (`200` replay / `201`) only after the durable write. Notifications are best-effort.

The server derives the service name stored in `details.service` (clients cannot set it for pricing-aware requests); a rename between a retry and the original is not a conflict.

`GET /api/public/pricing` -> `{ok:true, pricingVersion, showPrices, sample, config}` (no DB; amounts stripped when prices are not shown). Use it to refresh a long-open form.

Client: `src/features/inquiry/submit.ts` maps `pricing_changed` to `SubmitError "pricing_changed"` with `outcome.pricing`; `src/features/quote/pricing-client.ts` provides `getPublicPricing()`, `selectableServices()`, `startingPriceFor()`, `quoteView(config, selection)` (estimate, offered extras, removed extras, repaired selection, recommendation, upgrade, `seen` for `estimateSeen`) and `fetchLivePricing()`.

## 5. Snapshot (`inquiries.pricing_snapshot`, owner DTO field `pricing`)

`{v:1, pricingVersion, sample, pricesShown, vehicle, serviceId, serviceName, serviceCents|null, extras:[{id,name,cents|null}], travel:{policy,status,cents|null,label,zip}, subtotalCents, totalCents|null, complete, unknown[], at}`. Names are captured at submission; renaming, hiding or repricing later changes nothing. Retention, owner delete and CSV export follow the inquiry row (delete removes the quote too). CSV gained `Preferred contact`, `ZIP code`, `Website estimate (USD)` (total, or `To be confirmed`).

## 6. Owner quote API (owner-only; same auth, Origin and `X-Requested-With: manager` checks as other owner routes; a staging reviewer session gets 401)

Envelope: `{ok:true, ...}`; errors `{ok:false, error:{code, message, fields?}}`.

| Route                                             | Body                                                                                                                                                                                                                                                                                                                         | Response / errors                                                                                                                               |
| ------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET /api/owner/inquiries/:id/quote`              |                                                                                                                                                                                                                                                                                                                              | `{ok, quote: OwnerQuoteDto\|null, website: PricingSnapshot\|null, defaults, appointmentPriceCents}`; 404 for a missing inquiry or a partnership |
| `PUT /api/owner/inquiries/:id/quote`              | `quoteDraftSchema` (src/shared/quote.ts): `serviceId, serviceName?, serviceCents\|null, extras[{id,name,cents\|null}], additional{label,cents\|null}\|null, travel{cents?, override?, waived?, mileage{oneWayMiles, basis?, includedMiles?, ratePerMileCents?}}, finalCents, finalExplicit, customerNote, expectedRevision?` | same shape; `422 invalid` (`fields`), `409 conflict` (stale `expectedRevision`)                                                                 |
| `POST /api/owner/inquiries/:id/quote/communicate` | `{}`                                                                                                                                                                                                                                                                                                                         | same shape; `422 incomplete_quote`; 404 if nothing saved; idempotent                                                                            |

Rules: totals are computed **server-side** (`src/shared/quote-logic.ts`, shared with the demo client). Travel is a mandatory component: waived = 0; mileage inputs use `computeMileageFee` (falling back to the configured mileage policy for rate/included/basis; `override` needs `travel.cents`; waive and override together are invalid); a typed `cents` is used as is; policy `included` = 0; otherwise unknown. An unknown mandatory component leaves `computed.totalCents` null and `finalCents` null; the quote cannot be communicated unless the owner sets `finalExplicit:true` with an all-inclusive `finalCents`. Editing a communicated quote returns it to `draft` with `revision + 1`; `history` keeps the communicated amounts (oldest first, last 10). Communicating records that **the owner told the customer** (nothing is sent) and moves an inquiry still `new`/`contacted` to `quoted`. Audit rows `quote_save` / `quote_communicate` hold only the reference and `rev=N`.

Scheduling: `POST /api/owner/appointments` with an `inquiryId` and **no** `priceCents` prefills `price_cents` from the **communicated** quote's final amount (a draft prefills nothing; an explicit price or explicit `null` wins). It is an agreed amount, not revenue; completion and customer-history rules are unchanged (`amountCents` is never defaulted). Community visit pricing/durations come only from the community service snapshot; a regression test proves quote/travel/extras changes never alter them.

Owner client: `src/features/quote/owner-quote.ts` (`OwnerQuoteClient {get, save, communicate}`, `getOwnerQuotes()`, `QuoteApiError`, demo and live). Manager code only; it must never be imported by public pages (test-enforced).

## 7. Keeping the Worker and the site in sync

Both read the same three JSON files and the same builder, so for one commit they produce the same `pricingVersion` (parity test). **Staging** builds the static site and the Worker from the same commit in one deployment, so they cannot drift; `STAGING_SHOW_PRICES` in `worker/wrangler.staging.toml` must equal `VITE_STAGING_SHOW_PRICES` of that build (mismatch = every request answers `pricing_changed`; fail-closed, visible immediately).

**Production consequence:** the static site (Cloudflare Pages) and the Worker deploy separately. If the owner publishes a price change (Pages CMS commits to the repo), the site rebuilds but the Worker still has the old bundled config until it is redeployed. Customers on the new site then get `pricing_changed` on every submit (nothing stored, fail-closed) until the Worker catches up; customers on an old cached page get it the other way round. **Recommendation (safest):** (1) build the Worker from the same repository and commit with Workers Builds and make any change under `src/content/{services,extras,travel}.json` redeploy it (watch paths include `src/content/**`); (2) keep the schema gate as the first build step; (3) treat a price edit as "done" only when both deployments show the same `pricingVersion` (`GET /api/public/pricing` vs the site's `pricingVersion`); (4) have the form call `fetchLivePricing()` and prefer the Worker's numbers when they differ, so a lagging static site never shows a price the Worker will reject. Not recommended: runtime-fetching the config from the Worker as the only source (breaks the static, no-JS-needed price display and SEO of service pages). A deploy where the Worker is NEWER than the site simply makes old pages answer `pricing_changed` and recover on reload.

## 8. Migration and deployment order

`worker/migrations/0007_quote_pricing.sql` (schema 7; rollback `worker/migrations/rollback/0007_down.sql`; section in `docs/MIGRATION-HANDOFF.md`, embedded verbatim and tested). **Apply 0007 BEFORE deploying the Worker built from this phase**: it is additive (expand), so the previous Worker keeps working on schema 7; a schema-7 Worker on schema 6 answers `503 schema_outdated` and `scripts/check-schema-gate.mjs` stops the build. Rolling back: deploy a schema-6 Worker first. This phase was **not** applied to any remote database.

## 9. Outstanding business inputs (NOT invented; owner must supply)

Real per-vehicle prices for each service and the owner's approval (`pricesConfirmed`, per-service `hidePrice`); which vehicles each service is not offered for; what each package includes (nothing here claims inclusions); the extras catalogue (names, prices, which services they apply to or are included in); the travel policy and its numbers (flat fee, ZIP zones and fees, or mileage rate, included miles and basis; whether travel is ever free); service-area ZIP coverage; the `upgradeTo` ladder; whether "everyday" dirt should steer to a package. Until then production shows "Request a personalized quote" and travel is "confirmed individually".

## 10. NOT verified

Hosted Pages CMS rendering/serialization of the new fields; behaviour on real Cloudflare D1 (tests use SQLite through the d1 shim; `ALTER TABLE ... DROP COLUMN` in the rollback and the `audit_log` rebuild follow the 0006 pattern but were not run on D1); the migration against a real database; Workers Builds watch-path configuration; a hosted staging deploy; cross-browser behaviour of the (not yet built) UI; production bundle contents beyond the source-level import checks and the added scan markers (`INSERT INTO quotes`, `FROM quotes WHERE`, `pricing_snapshot`) - run `npm run build:static && npm run check:public-output` before release.

## 11. Permanent ids, order and CMS recovery (added to Phase 1)

- **Ids.** Services and extras have permanent ids that are never derived from a name or list position. Pages CMS has a `uuid` field type but its docs do not say it is generated for new list items or that existing readable ids are accepted, so the id field stays a hidden string and a GitHub Action (`.github/workflows/ensure-ids.yml`, `scripts/ensure-service-ids.mjs`, helpers in `scripts/lib/ids.mjs`) writes an opaque `svc-<12 hex>` / `extra-<12 hex>` id after the owner saves (first holder of a duplicated id keeps it). The build validator (`scripts/check-content.mjs`) fails on duplicate/malformed ids and warns on missing ones. `withServiceIds` (shared by site and Worker) never invents ids: an item without a unique id is "pending" (`id: ""`), listed on the website but absent from the pricing config (an issue is reported), so it cannot be priced, requested, or linked. Existing ids `exterior-shine`, `interior-refresh`, `thorough-clean` are untouched, and snapshots store ids plus the names the customer saw.
- **Order.** The list position is the display order (`order` is derived `index + 1` and the legacy numeric `order` key is ignored and removed from the CMS form); a new service appends at the end. Public pricing, the starting-price cards and the quote form all use that order.
- **Draft recovery.** Tolerant normalizer tests (`src/test/cms-recovery.test.ts`), additive-only schema rule, owner note in `docs/CONTENT-GUIDE.md` and in Manager > My website.
- Tests: `src/test/service-ids.test.ts`, `src/test/content.test.ts`, `src/test/cms-serialization.test.ts`, `src/test/cms-recovery.test.ts`.

## 12. Owner side in the Manager (Inquiries, Prepare quote, Website guidance)

- **Inquiry detail** (quote requests) shows, in order: customer, vehicle and location, requested service (with the website estimate and paid extras), concerns, **price as the customer saw it** (from `pricing`, never recomputed; unknown parts read "To be confirmed"), additional interests, appointment preference (a preference, not an appointment), contact (Text / Call / Email customer; Email only when an address exists) and the main actions Prepare quote / Arrange appointment. Empty sections are not rendered. Code: `src/components/manager/quote/`.
- **Prepare quote** is a sheet: one all-inclusive amount by default, optional itemizing, mileage worked example from `computeMileageFee`, save draft, history of communicated amounts. The message is a deterministic template (`buildQuoteMessage`); Copy / Open text / Open email never record anything, only "I sent this quote" calls `POST .../quote/communicate`.
- **Arrange appointment** prefills the agreed amount from the communicated quote (a draft is offered as a one-tap choice only). The form always sends `priceCents` for an existing customer, so a cleared amount is not refilled by the Worker.
- **Additive Worker/contract change:** `GET /api/owner/inquiries?filter=due&today=YYYY-MM-DD` (open records whose follow-up date is on or before `today`; `counts.due` is returned with every search). Manager Home's three counts (New inquiries, Needs a response = `follow-up`, Follow-ups due = `due`) come from the same search call as the list, so each equals the number of rows its link lists (`worker/test/owner-quote-flow.test.ts`, `src/test/manager-owner-quote.test.tsx`). `dated` remains valid in the address as "All scheduled follow-ups".
- **My website** (see `docs/FINAL-WEBSITE.md`) shows one list of editing areas with read-only guidance only: the derived "Starting at" price per service, which vehicle types still read "Price to be confirmed", the travel policy in force, and any extra the site could not use. It does not edit prices and has no per-area links into the editor (the hosted editor's page addresses are not documented). Owner-typed service references in extras and upgrades are service names resolved to permanent ids at build time.

## Invalid configuration at build and at runtime (audit)

A bad amount, a duplicate id, overlapping ZIP zones or an unknown reference never throws and never becomes $0: the amount is "not priced", an invalid ZIP table is "confirm travel", the first of a duplicated id wins, an item without an id is not offered. The build log prints `[pricing] N configuration issue(s)` (prerender) and the Worker logs `pricing_config_issues` once per isolate (the `where` paths only). The Worker never 500s the whole API for it. Tested in `worker/test/audit-backend.test.ts` ("an invalid pricing configuration fails closed at runtime").
