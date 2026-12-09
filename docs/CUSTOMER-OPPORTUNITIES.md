# Customer Opportunities: enhancement report

Status: implemented locally on an isolated branch. **Not pushed, not migrated, not deployed, not verified on any hosted system or real device.** This is the one consolidated report for the enhancement. The hosted-acceptance master remains `docs/HOSTED-ACCEPTANCE.md`; the steps specific to this enhancement are in `docs/CUSTOMER-OPPORTUNITIES-ACCEPTANCE-ADDENDUM.md`.

## 1. Identity

- Branch: `customer-opportunities` (local only).
- Baseline: tag `rc-final-cycle` at `4a38028` ("Fix two intermittent test failures").
- Commits on top of the baseline: `7d9d324` (shared contract), `7ce8b70` (rules engine, migration 0008, owner API, tests), `37b90de` (owner UI, demo fixtures, Home and Grow integration, Help topics), plus the documentation commit that contains this file. **Final hash: pending** (record it here when the lead commits).
- The frozen release candidate stays at `REQUIRED_SCHEMA = 7`. This branch requires 8.

## 2. What the owner gets

A "Customer opportunities" page under Grow My Business. Each card is one customer or business with one plain, fact-based reason to get in touch (a past customer who has not booked, a quote still waiting, a maintenance customer who is due, another vehicle, a partner with no recent visit, a review window, a referral). Cards show the last service, the owner's own communicated quote price when relevant, and Call, Text or Email buttons only for methods that exist. Actions: Mark as reached out, Remind me later (snooze), Dismiss, Arrange appointment (opens the existing appointment form pre-filled; nothing is booked until saved), View customer. A per-customer "Do not suggest promotional contact" control and a settings panel (days per category, categories on/off, restore defaults). Home shows a count ("N customer opportunities") only when it is above zero. Help & Support has three new topics.

What it is not: nothing is sent, scheduled or called automatically; no AI; no score, revenue or lifetime-value figure; no campaigns; no second customer database; no new navigation tab, cron job or push notification.

## 3. Architecture and reuse

Four separated layers:

- **Contract and rules (pure, shared):** `src/shared/opportunities.ts` (types, defaults, setting choices, priorities, API paths, validation) and `src/shared/opportunities-engine.ts` (`evaluateOpportunities`, `buildOpportunities`, `countCards`, `cardsForFilter`). No storage, clock, network or randomness: same input, same cards, same order. The site's demo and the Worker run the same engine.
- **State and data (Worker):** `worker/src/opportunities.ts` builds engine input from D1 with bounded queries, applies owner state, persists decisions, serves the owner routes.
- **Config:** thresholds and category switches are stored as one JSON value in the existing `settings` table under `opportunity_settings`. The review destination is the existing toolkit pack `business.reviewUrl` (https only).
- **Presentation:** `src/features/opportunities/*` (hooks: live API or in-memory demo; fixtures; links) and `src/components/opportunities/*`, routed at `/manager/opportunities` (`src/routes/manager.opportunities.tsx`).

Reused: existing owner auth/CSRF/origin handling in `worker/src/index.ts` (the module is mounted after the other owner routes), `inquiries.follow_up_date`, `quotes`, `appointments`, `visits`, the appointment form, `ContactAction`-style contact links, `todayInGeorgia`, `btn()`, the Help content system, `getSetting/putSetting`. Customers are not copied: opportunity tables hold ids, reason keys and dates only.

## 4. Database change

Migration `worker/migrations/0008_opportunities.sql`, rollback `worker/migrations/rollback/0008_down.sql`.

- `opportunity_state(key PK, inquiry_id, category, state IN snoozed/reached_out/dismissed/resolved, until_date, request_id, updated_at)` with an index on `inquiry_id`.
- `opportunity_restriction(inquiry_id PK, created_at)`.
- Sets `schema_meta.version = 8`. `REQUIRED_SCHEMA` in `worker/src/schema.ts` is 8.
- Additive and backward compatible (expand step): no existing table, column or row is changed; `audit_log` is not rebuilt (these actions write no audit rows). **No backfill**: production starts with no opportunity decisions, and every opportunity is computed from existing records.
- Rollback drops both tables (destroys the owner's decisions and restrictions; customer records untouched), sets the version back to 7. A schema-8 Worker answers 503 `schema_outdated` against a rolled-back database, so deploy a schema-7-compatible Worker first. Roll-forward through Git is preferred, as for earlier migrations (`docs/HOSTED-ACCEPTANCE.md` section 11).
- Gate: `scripts/check-schema-gate.mjs` compares the database version to `REQUIRED_SCHEMA`, so a Worker build for this branch fails closed until 0008 is applied. `docs/MIGRATION-HANDOFF.md` has the 0008 section and verification queries.
- Local tests apply the migrations with a SQLite shim, not D1.

## 5. Category rules (as implemented)

Dates are Georgia business dates (`src/shared/georgia-date.ts`); timestamps (`communicated_at`, appointment `created_at`) are converted to a Georgia date. "Days" means whole calendar days between dates. A missing, malformed or future date means no opportunity (cautious omission). A customer with no existing contact method gets no card. Records considered: quote inquiries with status `completed` (and a `completed_on` date) or `new/contacted/quoted/agreed`, and partnership inquiries not `closed`.

Defaults and allowed choices (owner settings):

| Category             | Default | Choices              |
| -------------------- | ------- | -------------------- |
| Returning            | 90 days | 30, 60, 90, 120, 180 |
| Maintenance          | 30 days | 14, 30, 45, 60, 90   |
| Quote                | 7 days  | 3, 7, 14, 21, 30     |
| Partner              | 60 days | 30, 60, 90, 120, 180 |
| Review window        | 3 days  | 1, 2, 3, 5, 7        |
| Referral min jobs    | 2       | 2, 3, 4, 5           |
| Each category on/off | all on  |                      |

Priority (lower first, deterministic, no score): quote 1; maintenance and vehicle 2; returning and partner 3; review 4; referral 5. Cards sort by primary priority, then the earlier reason date, then card id. A customer has one card: the highest-priority reason is primary and the others are listed as secondary reasons.

Reason key: `category:record id:triggering event date`. A job's "last" record is the most recent completed job (ties by id).

- **Returning.** Last reliable completed job (status completed, real date, not in the future) is at least `returningDays` ago. Suppressed by a future follow-up date on that record, an upcoming appointment, or a saved appointment (see 8). Event date is the completion date.
- **Maintenance.** Same last job, at least `maintenanceDays` ago, and some record in the customer group has the explicit "recurring care" interest from the form. Suppressed by a future follow-up, an upcoming appointment of any kind, or an upcoming appointment whose service text contains "maintenance".
- **Quote.** A quote with a recorded `communicated_at` (the owner actually gave it), at least `quoteDays` ago, on a record whose status is not completed/closed/declined/lost/not_proceeding. The card shows the owner's communicated price (`quotes.final_cents`), never the website estimate; quotes never communicated are not tracked. Suppressed by a future follow-up, an upcoming appointment or a saved appointment. A quote status only qualifies if the Worker loads it (`new`, `contacted`, `quoted`, `agreed`).
- **Vehicle.** The customer said on the form they have another vehicle, the record is not closed, and the event exists: for a completed job its completion date, otherwise the date the quote was communicated (no date, no opportunity). Not offered when a different completed job of that customer is dated after the event. Suppressed by future follow-up or appointment.
- **Partner.** A partnership (its own card; never merged with people) whose last completed visit is at least `partnerDays` ago, not ended (stage not "not_proceeding"), no proposed or confirmed future visit. Suppressed by a future follow-up on the partnership. The card links to the partnership record.
- **Review.** Only when a review destination is configured. Last job completed within `reviewWindowDays` (including the day itself). Key is per completed job, so one request opportunity per job. The wording asks for an honest review; there is no incentive or sentiment filtering. The app does not send anything or record that a request was sent.
- **Referral.** Number of reliable completed jobs in the customer group is at least `referralMinJobs`. Lowest priority. Key is per last completed job, so **a new completed job creates a new referral reason even if an earlier one was reached out or dismissed** (the earlier key stays handled). The label says only "N completed jobs"; it never claims the customer was satisfied.

Each category can be turned off; turned-off categories produce nothing.

## 6. Lifecycle

States: available, snoozed, reached_out, dismissed, resolved (and "suppressed", present in the contract but never written by this version).

- **Mark as reached out** is permanent for that key (an optional date is stored but informational only). **Dismiss** is permanent for that key. **Snooze** hides until the chosen date (today to 366 days ahead, Georgia date); on that date the reason is re-evaluated like any other, and is dropped if it no longer qualifies. A snoozed key can be changed to a later action; a key that is reached out, dismissed or resolved is never changed by a later or duplicate action.
- Time passing never recreates a handled key. A new qualifying event (new completed job, newly communicated quote, new visit date) has a different key and starts fresh.
- **Resolved**: when an appointment is saved on or after the reason's date for a returning, maintenance, quote or vehicle reason, the Worker records that key as resolved on the next access. Cancelling the appointment later does not bring it back. Only active appointments (requested or confirmed, private or community) count.
- Idempotency: each action carries a `requestId`; a repeat of the same request changes nothing and reports `applied: false`.
- Opening the phone, text or email app never records anything.

## 7. Contact restrictions

"Do not suggest promotional contact" stores one row per customer record. Semantics: the customer vanishes from opportunities only (if any record in a consolidated group is restricted the whole group is hidden). Their records, schedule, history, appointments and status messages are untouched; operational contact (confirming or rescheduling a booked job, answering a request, a requested callback) is the owner's normal work and is not blocked by this app. Restriction applies to promotional opportunity suggestions, nothing else. It can be removed ("Allow suggestions again"). Restriction rows are per record id, so a second record for the same person with different details is not restricted unless it groups with the first (section 8). **This is a record of the owner's decision, not a legal-compliance mechanism**: it does not by itself satisfy any consent, opt-out or telemarketing law and no such claim is made. The owner remains responsible for how they contact people.

## 8. Consolidation and identity

- Two quote records are one customer only when the normalized name matches AND (the same normalized phone OR the same normalized email). Transitively linked records form one card.
- Name alone, phone alone or email alone never merges. Other records sharing a name, phone or email are counted as "possible related records" (a number, never a merge) and their history is not shown on this card.
- Partnerships are always their own card; their display name is the organization name.
- The card's contact methods: call and text need a phone on any grouped record, email needs an email; the record's recorded preference is listed first.

## 9. Integration with follow-ups, appointments, partnerships

- `inquiries.follow_up_date` stays authoritative. A future follow-up date on the relevant record suppresses returning, maintenance, quote, vehicle and partner reasons (the existing reminder already covers it). Opportunities never write, change or create a follow-up date; there is no second reminder system. Review and referral do not check follow-ups.
- Appointments: "Arrange appointment" opens the existing form with customer and vehicle pre-filled and no price carried over. Upcoming and saved appointments suppress or resolve reasons as in section 6.
- Partnerships: visits table supplies the last completed visit and any proposed or confirmed future visit; the card links to My Partnerships.

## 10. Settings

Stored with the existing settings mechanism (one JSON value, validated against the fixed choice lists; unknown or invalid stored values fall back to defaults). Changing a setting changes only when things appear. Owner-only `GET/PUT /api/owner/opportunities/settings`. "Restore defaults" in the UI.

## 11. Retention, deletion and privacy

- Deleting an inquiry deletes its `opportunity_state` and `opportunity_restriction` rows in the same batch (with a fallback cleanup) and the scheduled purge also removes orphans.
- No names, phones, emails, notes or amounts are copied into the opportunity tables. They hold reason keys (category, record id, event date), states and dates. Opportunity actions write no audit rows. Customer details appear only in owner API responses, in memory in the owner's browser (React Query, no browser storage), never in URLs, analytics, notifications or public output.
- API: owner-only, behind the existing owner auth, session, CSRF and origin checks. A staging reviewer and anonymous callers are refused (tested locally). Routes: `GET /api/owner/opportunities` (filter, limit 1-50, cursor), `/summary`, `POST /action`, `GET/POST/PUT /restriction`, `GET/PUT /settings`.
- The page is behind the Manager (never in public navigation, noindex, no-store like the rest of `/manager/*`). Static prerendered pages contain no dollar-amount strings from this feature; amounts only appear from live owner data.

## 12. Cost, free tier and query behaviour

- Computed on access; no cron, no stored candidate list. One list or summary request runs **9 bounded queries**: settings; completed quote inquiries; open quote inquiries; partnership inquiries; communicated quotes; appointment aggregates; visit aggregates; opportunity states; restrictions. Record queries are capped at **2000** rows each (newest first); the quote, appointment, visit, state and restriction queries are capped at 2000, 10000, 10000, 10000 and 10000 respectively. Beyond the caps, the OLDEST candidates are dropped silently: for a small mobile-detailing business this is expected to be far away, but it is a stated limit, not an "unlimited" claim.
- Home calls the summary endpoint, which currently runs the same evaluation as the list (it is not cheaper per request); it is requested when the Manager Home renders. An action adds an existence check plus an upsert and a read-back.
- D1 free-tier effect: each page view or Home view costs about 9 queries; rows read depend on data size and are **not measured on real D1**. Local test timings come from the in-memory SQLite shim and say nothing about real D1 latency or billed rows. Any quota statement must be checked against Cloudflare's current published limits; none is made here. No new paid dependency.
- JSON extraction from `details` is done in SQL per candidate row; there is no index on those fields.

## 13. Accessibility and interface

Uses the existing design system (white surfaces, charcoal headings, deep-teal actions, existing card and button styles, no animation). Filter chips and action buttons have minimum 44px-class touch targets; the filter is a labelled navigation with `aria-current`; the snooze options are a labelled group with `aria-pressed`; errors use `role="alert"` and status uses `role="status"`; contact buttons carry accessible names including the customer name; state is never colour-alone (text labels and icons). Secondary actions sit in one compact area. Not yet checked: screen-reader passes, 320-1440 px visual review on a real device and bottom-nav overlap on a real phone (see section 16).

## 14. Limitations

- Candidate caps (section 12); oldest dropped first.
- "Mark as reached out" is the only recorded contact. There is no record that a review request, text or email was actually sent; the app cannot know. No review-link click tracking.
- Quote opportunities exist only for quotes with `communicated_at`; a price told by phone and never recorded in the quote flow produces no opportunity.
- Maintenance only for customers who ticked the recurring-care interest. Vehicle only on the explicit form interest. The appointment "maintenance" test is a case-insensitive text match on the service name.
- A snoozed reason that stops qualifying simply disappears. A completed job without a `completed_on` date yields nothing (cautious omission).
- Resolution by an appointment is written lazily on the next page or Home load, not at booking time.
- The "suppressed" state exists in the contract but is not written.
- Partnership matching is by record, no consolidation across partnerships.
- Customers spelled differently (name variants) are not merged; they appear as possible related records only.
- Settings are global to the one owner; there is no per-customer override other than the restriction.

## 15. Decisions made without owner guidance

- Defaults and choice lists in section 5.
- Referral key is per last completed job (a new job can produce a new referral reason).
- Reached-out is permanent per key; the optional date is informational.
- Any restricted record in a consolidated group hides the whole group.
- Home shows a count only when above zero and only after hydration.
- Snooze limit of 366 days; page size default 20, max 50.
- Candidate cap 2000.
- Review eligibility depends on the existing toolkit review URL (no new setting).
- Cards without any contact method are omitted.
- Restriction wording is "Do not suggest promotional contact", chosen to avoid implying legal status.

## 16. Not tested live

Everything below is unverified at the time of writing: migration 0008 on a real D1 (local SQLite shim only), real D1 query cost and latency, the gate with `GATE_D1_TOKEN`, Cloudflare Access and staging session isolation for these routes, the deployed build and routing of `/manager/opportunities/`, real iPhone Safari/PWA behaviour (touch targets, bottom nav, `tel:`/`sms:`/`mailto:` handoff), screen reader behaviour, the Pages CMS, and push notifications (none added).

Automated tests, at time of writing, to be refreshed before release: engine tests (`src/test/opportunities-engine.test.ts`), UI tests (`src/test/opportunities-ui.test.tsx`), Worker route and review tests (`worker/test/opportunities-routes.test.ts`, `worker/test/opportunities-review.test.ts`), and updated schema/docs tests. Pass counts: pending, run `npx vitest run` and record the result.

## 17. Reuse for other businesses

The rules engine takes plain records and settings and has no business facts in it. For another business: keep the contract and engine, map that business's records to `EngineRecord` in a Worker loader, change the default thresholds and category labels, set the review destination in that business's toolkit pack, and keep the restriction and lifecycle tables. Each business should get its own database and its own owner access; nothing here is multi-tenant. The vehicle and partner categories are specific to detailing and community partnerships and can be switched off or removed.
