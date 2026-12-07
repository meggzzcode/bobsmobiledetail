# Final cycle: website management, ids, pricing configuration, media

Scope: Manager > My website, `.pages.yml`, the permanent-id automation (`scripts/ensure-service-ids.mjs`,
`.github/workflows/ensure-ids.yml`, `scripts/commit-media.sh`), the pricing configuration (`src/shared/pricing*.ts`,
config audit only), and the media workflow. Everything below was exercised locally; nothing was pushed or deployed and
no remote setting was changed. Hosted behaviour is listed under "Hosted acceptance items".

## Findings

Classification: D defect, U usability weakness, P preference, B missing business input, H hosted-unverified.

| #   | Finding                                                                                                                                                                                                                                                                                                          | Class | Status                                                                                                                                                                                                                                                                                                                                            |
| --- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | My website listed Services & Prices twice (an overview card and a separate "Prices, extras and travel" panel), plus a "Photos" panel, a help panel and a note. Four overview cards opened a dialog even on a live build.                                                                                         | U     | Fixed. One list: View my website, Photos & Logo, Services & Prices, Optional Extras, Travel Charges, Business Information, Special Offers. One "Open my website editor" button. Starting prices and the travel summary sit inside their own area.                                                                                                 |
| 2   | Per-area links used `<CMS_URL>/file/<name>`. Pages CMS documents no URL scheme for opening a collection or file (checked pagescms.org/docs/configuration/content: the only app link is the app root), and `VITE_CMS_URL` is documented as `.../OWNER/REPO` with no branch segment, so those links could be dead. | U/H   | Fixed by removing them: no deep links. The page names the entry to choose; the area titles equal the `.pages.yml` labels (test). The editor label "Travel Policy" was renamed "Travel Charges" to match.                                                                                                                                          |
| 3   | The page said changes "update the website automatically", a claim about publication it cannot establish.                                                                                                                                                                                                         | U     | Reworded: "rebuilt, usually within a few minutes".                                                                                                                                                                                                                                                                                                |
| 4   | A service saved without an id (not yet processed by the id job) was invisible to the owner.                                                                                                                                                                                                                      | U     | Fixed where it can be known accurately: the build knows which items had no usable id when it was made (`pendingItems`, `pendingNames`). The page shows "Finishing your new service: X. It can't be priced or requested until that finishes, usually a few minutes. If this is still here after an hour, ask your website helper." No dashboard.   |
| 5   | `ensureIds` silently skipped a file that was not valid JSON and printed "All ids present" (exit 0).                                                                                                                                                                                                              | D     | Fixed: invalid JSON throws and fails the job visibly; only a missing file is skipped. Test.                                                                                                                                                                                                                                                       |
| 6   | A malformed id (for example upper case) fails every build (`findIdProblems`) but the id job never repaired it, so only a person could unblock publishing.                                                                                                                                                        | D     | Fixed: `assignMissingIds` replaces an id that does not match `ID_PATTERN` (it can never have been published, because the build rejects it). Valid unique ids are never rewritten. Tests.                                                                                                                                                          |
| 7   | Both workflows fire only for the engineering branch name. After production moves to `main` neither would run.                                                                                                                                                                                                    | D     | Fixed: both also list `main`. A test requires the two workflows to watch the same branches. Which branch production builds from is still the lead's/Cowork's decision (H).                                                                                                                                                                        |
| 8   | Extras and suggested upgrades were configured by typing a service's permanent id, which the owner cannot see (the id field is hidden). That is an owner-entered technical identifier.                                                                                                                            | U     | Fixed: the fields now take the service NAME (as the gallery's "Related service" already did); `resolveServiceRef` resolves it to the id when the site and the Worker build the config. Exact ids still work. Ambiguous or unmatched names are never guessed: the extra is not offered and the page says so (fails closed). Tests.                 |
| 9   | Per-vehicle extra prices (`vehicleAmounts`) had no dollar validation or "dollars" wording.                                                                                                                                                                                                                       | U     | Fixed: same dollars-only pattern as every other money field. A test walks `.pages.yml` and requires every money field to be a text field with the dollar pattern (no number or cents fields).                                                                                                                                                     |
| 10  | Pricing core (integer cents, vehicle rates, derived starting price, extras compatibility, five travel policies, unknown vs zero, server-side calculation, version validation, snapshots)                                                                                                                         | -     | Already correct and covered by `pricing.test.ts`, `pricing-content.test.ts`, `price-policy.test.ts`, `worker/test/quote-pricing.test.ts` (including snapshots unchanged after rename/hide/price change). New config-level tests added (below). No paid mapping and no mileage rate exist; the mileage rate comes only from the owner's own entry. |
| 11  | The media workflow (HEIC/MOV conversion, orientation, compression, variants, metadata removal, last-good preservation, 12/2/3 limits, no routine permission box, no Photo Check page, publish gate)                                                                                                              | -     | Already correct: 109 media tests pass with Pillow, ffmpeg and git present (none skipped). Not changed.                                                                                                                                                                                                                                            |
| 12  | Production prices are not approved.                                                                                                                                                                                                                                                                              | B     | Outstanding: `pricesConfirmed` stays false and ships no per-vehicle price. The owner's written approval and real prices are needed (see docs/QUOTE-PRICING.md).                                                                                                                                                                                   |
| 13  | The owner can still open a stale draft from a second editor tab whose form was loaded before the id job added an id, and saving it would write the item back without its id (the hidden field is not in the stale form).                                                                                         | H     | Cannot be established locally. Consequence if it happens: the id job assigns a NEW id (the first id had no customer-visible use yet; ids are assigned within minutes of the first save). Check listed below.                                                                                                                                      |

## Website page (Manager > My website)

- One entry button, `Open my website editor` (a real link to `VITE_CMS_URL` on a live build; on the demo or a live
  build with no editor URL set it opens an explanatory dialog, because nothing can open). `View my website` beside it.
- Six area cards (information, not controls) in the agreed order. Under Photos & Logo: the gallery capacity line and
  photo notices (unchanged, quiet when fine). Under Services & Prices: the "customers see prices only after you tick
  confirmed" line and a closed "See the Starting at prices" disclosure (derived prices, read only). Under Optional
  Extras: any extra the website could not use, named. Under Travel Charges: the policy in force.
- Stale draft help is a closed disclosure with the same safe steps (discard the unsaved draft, never restore it,
  prices stay hidden until the owner confirms). The earlier explanatory paragraph was shortened.
- Only publication facts the build can know are shown (pending ids). Nothing says a change is live.
- Evidence: `evidence-final/website/` (390, 360, 320, 1440; no horizontal overflow; axe serious/critical = 0).

## Permanent ids: the sequence, case by case

Mechanism (unchanged): a new service or extra is saved by Pages CMS without an id (hidden string field). The
`Ensure permanent ids` workflow runs `scripts/ensure-service-ids.mjs` through the same race-safe loop as media
(`scripts/commit-media.sh`: process, commit, push, on rejection fetch, rebase, redo; never force-push; a rebase
conflict drops its own unpublished commit and redoes the work from the new tip) and pushes `Add permanent ids [skip ids]`.

What each build does with the first (id-less) CMS commit, from the code:

| Content in the first build    | Build (`scripts/check-content.mjs`, `withServiceIds`)                        | Visitors                                                                                                                                          |
| ----------------------------- | ---------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| new service or extra, no id   | warning only; build passes                                                   | Listed as "pending": no price, not in the quote form, no `?service=` link, unknown to the Worker. No crash (`cms-recovery`, `service-ids` tests). |
| duplicated id (a copied item) | build FAILS (`findIdProblems`); Workers Builds keeps the previous deployment | Previous version stays live. The id job then repairs the later copy and the next build passes.                                                    |
| malformed id                  | build FAILS                                                                  | Previous version stays live. The id job now replaces it (fix 6) and the next build passes.                                                        |
| invalid JSON                  | build fails; the id job also fails visibly (fix 5)                           | Previous version stays live until the owner saves a valid file.                                                                                   |

Cases simulated with the REAL scripts against a local bare repository (`src/test/ids-workflow.test.ts`, 16 tests):
initial service and extra creation (appended, existing ids untouched, second run a no-op); two services with the same
name get distinct ids; rename, hide and reorder across consecutive owner edits change no id and write nothing;
historical references (gallery photo, existing readable ids) survive; the owner saves again while the job runs (both
new items get ids, the second save is kept, no force-push); a media-processing commit lands first on other files (ids
go on top, media commit kept); a media commit edits the same file (a converted photo path in `services.json`: our
commit is dropped and redone from the new tip, both changes kept); unreadable `services.json` fails with nothing pushed
and recovers once fixed; four rejected pushes fail visibly with nothing half-pushed and a re-run succeeds; a copied
item's duplicate id is repaired (original keeps its id). Build behaviour for an id-less item and for a duplicate is
checked by running the real `check-content.mjs` on a copy of the content.

Identity is never derived from a name or a position; owners type no technical id (extras refer to services by name,
see finding 8).

Residual risk that only the hosted platform can settle: whether the bot's push causes Workers Builds to build again.
A push made with the repository token does not start other GitHub workflows, but Cloudflare's builds are driven by the
Git integration, not by a workflow, so a push by the bot should be seen by it. That is an expectation, not a fact
(see H1). If it does not build, the corrected content (ids written) is on the branch but the live site still shows the
pending item until the next owner save; the next ordinary save fixes it, and no manual step by the owner is needed
for correctness (an id-less item is never wrongly priced). If H1 fails, the fallback is for Cowork to add a Workers
Builds deploy hook trigger to the id job; that needs a secret and is the lead's decision, not done here.

## Service identity and relationships (final clarification)

Owners see service NAMES; the system keeps permanent IDS. How the two are tied together:

| Relationship                                                  | Stored as                                                          | What a rename does                                                                                                                                       | Duplicate names                                                                                                 |
| ------------------------------------------------------------- | ------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| Prices, quote snapshots, inquiries, appointments              | permanent id                                                       | nothing: the id never changes                                                                                                                            | independent (each has its own id)                                                                               |
| Extra "offered with / already included in", suggested upgrade | the service name the owner typed, resolved to the id at build time | the `Ensure permanent ids` run rewrites the old name to the new one in extras and upgrades (same service id, old and new name each unambiguous, no swap) | never guessed: the reference stays as typed, the extra is hidden and the Website page reports "unknown service" |
| Gallery and before/after "related service"                    | name or slug typed by the owner                                    | same rewrite in `gallery.json` and `comparisons.json`; if it cannot be rewritten the photo stays on the site with no link                                | no link                                                                                                         |

The rewrite compares the commit before the owner's save with the saved file (`IDS_BEFORE_SHA`, `github.event.before`), so it needs no new storage. Without that history (first run, shallow clone) behaviour is the earlier one: nothing is rewritten and unmatched references fail closed.

Stale second editor: Pages CMS saves the whole file from the copy the editor opened. If a tab opened before the id job ran saves a new item back without its id, the job now gives the item its previous id back when exactly one earlier item had the same name and that id is now absent and one id-less item has that name. Ambiguous matches get a new id as before. Existing ids present in the file are never changed. Residual limit (hosted editor behaviour we cannot control): a stale save that ALSO renamed the item cannot be matched; the new id differs, earlier records keep their own snapshot and the old id shows as unknown. Recovery needs no developer: re-save the item once the new id is present; hosted acceptance checks it (`HOSTED-ACCEPTANCE.md` 8.11, 8.12, 18.4).

Tests: `src/test/service-ids.test.ts` (restore, ambiguity, rename cascade, swap left alone, duplicate names fail closed, gallery/comparisons rewrite, no previous version).

## Pricing configuration audit

Verified (existing tests plus `src/test/pricing-config-audit.test.ts`, 11 tests):

- Owner-facing money: every amount field in Services & Prices, Optional Extras (including per-vehicle) and Travel Charges
  is a text field restricted to dollars and optional cents (`125`, `$125.50`); no number or cents field. Text becomes
  integer cents without floats (`dollarsToCents`); anything else is unknown, never 0.
- Same-price, per-vehicle override, missing price, unavailable vehicle, hidden service, incompatible and already
  included extras, included / flat / ZIP / manually verified mileage travel, version validation, tampered amounts and
  immutable snapshots: covered by `pricing.test.ts` and `worker/test/quote-pricing.test.ts`. The new audit adds the
  snapshot-after-edit case at config level (price, extra, travel, visibility and name all change; the stored
  snapshot is byte-identical) and the name-reference resolution.
- The browser never decides money: the Worker recomputes from the shared config (`parity` tests) and rejects a changed
  version or tampered amount with nothing stored.
- Production pricing approval is OUTSTANDING (B): real prices, extras and travel rules, and the owner's written
  confirmation, before `pricesConfirmed` is turned on. The mileage rate is only what the owner enters; none is invented.

## Media (section 33) and CMS recovery (section 34)

- Requirements re-checked against the code and tests: ordinary iPhone uploads accepted (heic, heif, jpg, png, webp, mp4,
  mov, m4v, webm); HEIC and MOV converted; orientation corrected; compression and responsive variants; EXIF/GPS/XMP/ICC
  removed (and a planted GPS JPEG fails the output scan); framing without crops for ordinary shapes; a failed or
  too-small replacement keeps the last good photo; limits 12 photos (a pair counts 2), 2 videos, 3 homepage previews,
  extras withheld not deleted and reported; owner replacement and removal; the publish gate withholds every unprocessed
  original and nothing raw reaches `.output`; no permission checkbox and no Photo Check page exist
  (`media-management.test.ts` "no permission boxes").
- Concurrency with id automation: both jobs share one retry loop; they commit disjoint paths unless the media job
  rewrites a converted photo path inside a content file, which is the same-file case simulated above (both changes kept,
  no silent overwrite, no force-push).
- Stale-draft recovery in the editor remains the simple "discard the unsaved draft, never restore it" guidance. It is
  NOT claimed solved: loading older JSON shapes is covered (`cms-recovery.test.ts`) but the browser-editor behaviour is
  hosted-unverified (H3). A discarded or stale draft cannot mark prices confirmed: `pricesConfirmed` is a plain boolean
  that must be explicitly true in the committed file.
- Repository privacy remains a gate: the repository must be private before any real client media is uploaded
  (`docs/PRIVATE-REPO-READINESS.md`). Not changed, not done here.

## Tests added

- `src/test/ids-workflow.test.ts` (16): the real id script and `commit-media.sh` against a local bare repository, build
  validator behaviour for id-less and duplicate items, workflow-file invariants.
- `src/test/manager-website.test.tsx` (8): single editing list in the agreed order, labels match `.pages.yml`, no dead
  controls, read-only prices, demo dialog, pending-id and extras notices, stale-draft guidance.
- `src/test/pricing-config-audit.test.ts` (11): dollar fields, name-to-id resolution, fails closed, immutable snapshot.
- `src/test/manager-owner-quote.test.tsx`: the old WebsitePricing test now covers `StartingPrices` and `TravelNow`.
- `e2e/owner-quote-flow.cjs`: waits for the new `website-areas` test id.

## Hosted acceptance items (Cowork)

H1. Id sequence. In the staging editor add a service named "Test service" with no id and save. Expected within about
five minutes: (a) GitHub Actions shows `Ensure permanent ids` succeeded and the branch has a commit
`Add permanent ids [skip ids]` containing `svc-xxxxxxxxxxxx` for it; (b) Workers Builds shows a build for THAT bot
commit (not only the owner's); (c) the live staging site no longer shows the "Finishing your new service" note in
Manager > My website and the service can be selected in the quote form. If (b) does not happen, record it; do not
assume it. Then delete the test service (hide it instead if any inquiry referred to it).
H2. Same, for a new extra, and for two new services with the same name in one save (both must get different ids).
H3. Stale draft in the hosted editor: open Services & Prices in one browser tab, change a price in a second tab and
save, then save in the first tab. Confirm what the editor shows, that the "discard changes" route in the help text
exists with that wording, and that after a discard `pricesConfirmed` is still off. Also open the page, let the id job
add an id to a new service, and save again from the stale tab: confirm whether the id is lost (finding 13).
H4. The hidden Permanent ID field is preserved on save for existing items and accepted empty for a new item.
H5. The branch Workers Builds watches matches the branches in both workflows; when production moves to `main`, the
workflows (now listing `main`) run there too, and a failed workflow run notifies the repository owner.
H6. Editor entry names: confirm the six entries appear in the editor menu exactly as "Photos & Logo", "Services &
Prices", "Optional Extras", "Travel Charges", "Business Information", "Special Offers" (the page tells the owner to
pick the entry with the same name), and whether the hosted app has a stable direct address per entry. Only then
consider adding links.
H7. Media on the hosted pipeline (private repository first): iPhone HEIC photo, MOV clip, replacement with a too-small
photo (last good kept), 13th photo (withheld with notice), and that the original is absent from the deployed output.
H8. GitHub usage limits and Workers Builds minutes are within the free allowance; do not authorise paid capacity.

## Files touched outside the area

`.github/workflows/*` (branch list), `src/content/index.ts` (adds `pendingItems`), `src/shared/service-ids.ts`
(adds `pendingNames`), `src/shared/pricing-content.ts` (adds `resolveServiceRef`, a small addition used by
`buildPricingConfig`; the quote-journey agent should merge carefully if it also edits that file), `docs/CONTENT-GUIDE.md`,
`docs/QUOTE-PRICING.md`.
