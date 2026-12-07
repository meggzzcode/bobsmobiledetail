# Scheduling API (appointments and community visits)

Server side of the scheduling feature: owner-arranged private appointments and time blocks, and on-demand **community visits** for a partnership (apartment, HOA, ...). The owner proposes a dated visit with a decision deadline, residents request a specific slot (provisional), and the owner explicitly confirms or closes. There is **no** automatic confirmation, recurrence, messaging, waiting list, payment, account or revenue/viability logic. One technician, one schedule.

Code: `worker/src/scheduling.ts` (rules, SQL), `worker/src/community.ts` (settings, public read models), `worker/src/scheduling-routes.ts` (HTTP), `src/shared/scheduling*.ts` (contract and pure time/slot logic), `src/shared/scheduling-input.ts` (request validation). Schema: migration `0006_scheduling.sql` (schema version 6, see `docs/MIGRATION-HANDOFF.md`).

## Conventions

- Times are UTC instants with milliseconds (`2026-12-11T17:00:00.000Z`). Georgia local inputs (`localDate` `YYYY-MM-DD`, `startTime` `HH:MM`) are converted server-side with `localToUtc`; a wall-clock time that does not exist (spring forward, 2027-03-14 02:30) or happens twice (fall back, 2026-11-01 01:30) is refused with `invalid` and a friendly message.
- Success: `{ "ok": true, ... }`. Failure: `{ "ok": false, "code", "message", "error": { "code", "message" } }` (the nested copy matches the older routes). `invalid` adds `fields: string[]`; `conflict` adds `conflicts: string[]` (human-readable).
- All responses are `Cache-Control: no-store`, `Referrer-Policy: no-referrer`. Public responses also carry `X-Robots-Tag: noindex, nofollow`.
- Owner routes sit under `/api/owner` and use the existing owner authentication, `Origin` + `X-Requested-With: manager` on writes, and the schema guard (503 `schema_outdated` until migration 0006 is applied). A staging reviewer session is not an owner: it gets 401 on every one of them, like every other owner route (existing behaviour).
- Idempotency: every create takes an `idempotencyKey` (`[A-Za-z0-9_-]{8,80}`). Repeating it with the SAME content returns the original row (200 instead of 201); nothing is duplicated. Reusing a key for DIFFERENT content (another start time or partnership for appointments, blocks and visits; another slot or visit for a resident request) is refused (409 `conflict` / `invalid`), never answered with the original as if the new request had succeeded (`worker/test/audit-backend.test.ts`).

### Error codes

| code              | HTTP | meaning                                                                                 |
| ----------------- | ---- | --------------------------------------------------------------------------------------- |
| `disabled`        | 503  | public submissions are closed (`SUBMISSIONS_ENABLED` is not `true`)                     |
| `slot_taken`      | 409  | that slot already has an active appointment; the entered data was not stored            |
| `visit_closed`    | 409  | the visit is not proposed/confirmed any more (closed, canceled, started, community off) |
| `deadline_passed` | 409  | the decision/request deadline has passed                                                |
| `conflict`        | 409  | the time overlaps other active work (owner routes)                                      |
| `invalid`         | 422  | validation (including DST and slot generation errors)                                   |
| `not_found`       | 404  | unknown id, or a public page that is not available                                      |
| `bad_state`       | 409  | the transition is not allowed in the current state; nothing changed                     |
| `rate_limited`    | 429  | too many public requests (`Retry-After`)                                                |
| `schema_outdated` | 503  | the database is behind this Worker                                                      |

Public-only extras: `origin` 403, `unauthorized` 401 (`REQUIRE_ACCESS_FOR_PUBLIC` / staging), `verification_failed` 403 (Turnstile).

## Owner endpoints

| Method and path                                             | Body / query                                                                                                                                                                                  | Result                                                                                                                                                        |
| ----------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET /api/owner/schedule?from&to`                           | local dates, at most 62 days                                                                                                                                                                  | `{from,to,appointments[],visits[]}`: confirmed/completed private + block appointments, and non-draft visits overlapping the range with all their appointments |
| `POST /api/owner/appointments`                              | `PrivateAppointmentInput` (`inquiryId` xor `newCustomer`, `localDate`, `startTime`, `endTime` xor `durationMin`, `vehicle`, `service`, `address?`, `priceCents?`, `notes?`, `idempotencyKey`) | `{appointment}` 201                                                                                                                                           |
| `PATCH /api/owner/appointments/:id`                         | partial of the above (no customer)                                                                                                                                                            | `{appointment}`; only while `confirmed`; time changes are conflict-checked                                                                                    |
| `POST /api/owner/appointments/:id/cancel`                   | none                                                                                                                                                                                          | `{appointment}`; keeps customer and row; idempotent                                                                                                           |
| `POST /api/owner/appointments/:id/complete`                 | `{service?, amountCents? (null/absent = unknown), notes?, idempotencyKey}`                                                                                                                    | `{appointment}`; see Completion                                                                                                                               |
| `POST /api/owner/appointments/:id/move`                     | `{slotIndex}`                                                                                                                                                                                 | community booking to another free slot of the same visit                                                                                                      |
| `POST /api/owner/blocks`                                    | `{localDate,startTime,endTime,notes?,idempotencyKey}`                                                                                                                                         | `{appointment}` (`kind: "block"`)                                                                                                                             |
| `GET /api/owner/visits?partnerId`                           |                                                                                                                                                                                               | `{visits[]}` newest first (max 60), with appointments                                                                                                         |
| `GET /api/owner/visits/:id`                                 |                                                                                                                                                                                               | `{visit}`                                                                                                                                                     |
| `POST /api/owner/visits/preview`                            | `VisitInput` (key optional)                                                                                                                                                                   | `{slots, conflicts[]}`; errors as for create                                                                                                                  |
| `POST /api/owner/visits`                                    | `VisitInput`                                                                                                                                                                                  | `{visit}` 201, status `proposed`                                                                                                                              |
| `PATCH /api/owner/visits/:id`                               | partial `VisitInput`                                                                                                                                                                          | only while `proposed` with zero active appointments                                                                                                           |
| `POST /api/owner/visits/:id/confirm` \| `close` \| `cancel` | none                                                                                                                                                                                          | `{visit}`; see state machine                                                                                                                                  |
| `POST /api/owner/visits/:id/reservations`                   | `ManualReservationInput`                                                                                                                                                                      | `{appointment}`; same path and rules as a public request, but no status token                                                                                 |
| `GET,PATCH /api/owner/partners/:id/community`               | patch: `enabled?`, `publicName`, `publicWorkArea`, `publicArrival`, `privateAccess`, `permissionNotes`, `utilities`, `address` (length limits 80/300/300/500/500/300/200)                     | `{settings}`; `communityId` cannot be written                                                                                                                 |
| `POST /api/owner/partners/:id/community/activate`           | none                                                                                                                                                                                          | `{settings}`; generates the stable id once (12 random characters), idempotent                                                                                 |
| `GET,PUT /api/owner/community-service`                      | `CommunityService`                                                                                                                                                                            | `{service}` (`null` until saved); stored in the existing `settings` table                                                                                     |

`VisitInput`: `partnerId, localDate, startTime, endTime, deadlineLocalDate, deadlineTime, service{name,description,suitability,priceCents,durationMin,bufferMin,setupMin,packMin}, publicArrival?, idempotencyKey`. Creating requires community scheduling to be activated for the partner, slots that fit (`generateSlots`), a start in the future and a valid deadline (`validDeadline`: after now, before the start). Service, price, duration, buffer, setup/pack and the generated slots are **snapshotted** at publish.

## Public endpoints (no authentication)

| Method and path                                                    | Notes                                                                                                                                                                                  |
| ------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET /api/public/community/:communityId`                           | `{communityId,name,workArea,visits[],contactPhone}`; upcoming proposed/confirmed visits; empty `visits` = inactive state. Works while submissions are disabled (`bookingOpen: false`). |
| `GET /api/public/community/:communityId/visits/:visitId`           | `{community, visit}`; `visit.status` is `proposed/confirmed/closed/canceled/completed/expired` (`expired` = deadline passed unconfirmed)                                               |
| `POST /api/public/community/:communityId/visits/:visitId/requests` | `ResidentRequestInput` -> `{ref, statusToken, status}` (201; 200 on a replay). Gated like `POST /api/inquiries` (below).                                                               |
| `POST /api/public/status`                                          | `{token}` -> `{ref,status,visitStatus,communityName,localDate,startAt,endAt,durationMin,serviceName,priceCents,deadlineAt,arrival,contactPhone,communityId,visitId}`                   |

The response fields of each public route are spread at the top level next to `ok`. Ids: `communityId` 12 and `visitId` 10 characters from `A-Z2-9`; anything else is a 404.

Request gates, in order (same as `POST /api/inquiries`): `SUBMISSIONS_ENABLED` (else 503 `disabled`, **no state change at all**, not even the abuse counter), `Origin` check, `REQUIRE_ACCESS_FOR_PUBLIC` / staging sign-in, rate limit (own bucket, 10 per 10 minutes per client address, since residents share one network), schema guard, validation, Turnstile (skipped for a replay of an already stored `requestId`: that token was spent by the first attempt), then `expireDueVisits`, then the write. Requires only `name`, `phone`, `vehicle` (+ `slotIndex`, `requestId` UUID); `phone` uses the quote form's validation and normalization. Resident request notes are stored on the appointment, never shown publicly.

`POST /api/public/status` is a read, so it is **not** gated by `SUBMISSIONS_ENABLED` (residents must still see the outcome after booking closes). It has the Origin check, the access rule, and its own rate limit (30 per 10 minutes). The token is in the **request body**, never in a URL or query. An unknown, malformed, expired (30 days after the visit ends) or removed (customer deleted, link retired by the purge) token yields the same generic `404 not_found` body, produced by one hash + one query either way: no enumeration. `arrival` is returned only once the booking is confirmed or completed.

Public payloads are built field by field from explicit columns and typed as `PublicCommunity`/`PublicVisit`/`ResidentStatusView`: never resident names, phones, emails, vehicles or notes, never `privateAccess/permissionNotes/utilities/address`, amounts actually charged, revenue, owner details or internal ids. A test searches the serialized JSON for all of these. The community name shown is `publicName` (default: the organization), never the contact person's name.

### Status page URL shape

The static site cannot prerender per-community pages, so everything extension-less under `/community/` is answered by **one** prerendered shell page, `/community/` (the UI adds it to `vite.config.ts` `pages`):

- `/community/{communityId}/` and `/community/{communityId}/visit/{visitId}/` (path shapes are the UI's choice; the server serves any extension-less path under `/community/`);
- **`/community/status/#<token>`**: the token lives in the URL **fragment**, which browsers never send to any server (not in requests, logs or `Referer`). The page reads `location.hash`, immediately `history.replaceState`s it away if desired, and calls `POST /api/public/status` with the token in the body.

Serving: staging (`worker/src/staging-entry.ts`) rewrites such GET/HEAD paths to the shell **after** the staging session gate (anonymous callers are bounced to sign-in; files with an extension and all other paths keep their 404). Production (Cloudflare Pages): `scripts/finalize-static.mjs` writes `_redirects` with `/community/* /community/index.html 200` (only when the shell page exists) and a `_headers` block making `/community/*` `noindex`; the shell is kept out of the sitemap.

## State machines

Appointment `status`: `requested | confirmed | completed | canceled | not_proceeding`. Visit `status`: `proposed | confirmed | closed | canceled | completed` (`draft` exists in the contract but is never produced).

```
visit:        proposed --confirm--> confirmed --cancel--> canceled (owner_canceled)
              proposed --close----> closed (owner_closed)
              proposed --deadline-> closed (deadline)            (lazy, see below)
              confirmed -> completed  when the last requested/confirmed appointment is done and the visit has ended
appointment:  [public request] requested   (visit proposed)   -> confirmed (visit confirm) | not_proceeding (close/deadline) | canceled
              [public request] confirmed   (visit confirmed)  -> completed | canceled
              [private]        confirmed                      -> completed | canceled
```

- **Confirm** (one batch): `proposed -> confirmed` only if `status='proposed' AND deadline_at > now`, and all its `requested` appointments become `confirmed`; linked customers in `new/contacted/quoted` move to `agreed`. A second confirm is `bad_state` and changes nothing; an expired visit is `deadline_passed`. One request is enough (no minimum); zero is allowed too (the owner's explicit decision).
- **Close** without confirming: `proposed -> closed (owner_closed)`, requested -> `not_proceeding`, the window is released. **Cancel**: `confirmed -> canceled (owner_canceled)`, active appointments -> `canceled` (rows kept as history).
- **Lazy deadline enforcement** (no cron): `expireDueVisits(env, nowIso)` runs at the start of every owner schedule/visit read, every public community/visit/status read and every public write, and before confirm/close/cancel/reservations. Proposed visits with `deadline_at <= now` become `closed (deadline)` and their `requested` appointments `not_proceeding` (one batch). It never confirms anything. Independently, a proposed visit past its deadline is treated as non-bookable and as non-blocking in the SQL itself, so correctness never depends on it having run.
- A request on an already confirmed visit is inserted as `confirmed` in the same statement (status decided in SQL).
- Completion is allowed from `confirmed` only; `requested/confirmed/canceled/not_proceeding` never count as revenue.

## Overlap rules

Active intervals: confirmed/completed **private appointments and blocks**, plus **visits** that are `proposed` (only while `deadline_at > now`) or `confirmed`. A visit reserves its whole property window; resident appointments inside it never reserve time separately. Intervals are half-open `[start,end)`: adjacent is fine. Enforced for private-private, private-visit, visit-visit and every reschedule/visit edit.

## Concurrency design

What is relied on (documented Cloudflare D1/SQLite behaviour; **not verified against a real D1 database from this repository**): a D1 database is a SQLite database that executes one query at a time (single writer), each statement is atomic, and `db.batch([...])` runs its statements in order in one implicit transaction that rolls back entirely if a statement fails.

- Every write that depends on a free time or slot is **one conditional statement** (`INSERT ... SELECT ... WHERE NOT EXISTS (overlap)` / `UPDATE ... WHERE NOT EXISTS (overlap)`) and the code reads `meta.changes`. There is no read-then-write on a contended fact. Reads before a write only pick the values or the error message; the write re-checks visit status, deadline, start, community enabled, a per-visit revision (`visits.rev`, bumped on every edit so a booking can never use slots from a stale snapshot) and slot occupancy.
- **Resident request** = one batch: (1) appointment INSERT, conditional as above; (2) customer INSERT only if the appointment row exists and no quote customer with that normalized phone exists; (3) appointment re-pointed at the matching customer (so concurrent requests with the same phone never duplicate it); (4) optional status bump. Steps 2-4 require the appointment row, so a lost race (`slot_taken`) leaves **no customer and no partial rows**.
- Backstops that turn any bypass into an aborted batch, never silent corruption: partial UNIQUE index on `(visit_id, slot_index)` for `requested/confirmed/completed`; UNIQUE `public_ref`, `token_hash`, `idempotency_key` (appointments and visits); UNIQUE `inquiries.completion_appointment_id`; UNIQUE `inquiries.community_id`. After an aborted batch the code re-reads the idempotency key and replays, or retries with a new reference.
- **Replay and the token**: only `sha256(token)` is stored, so a replay of the same `requestId` cannot return the original token; it returns a fresh one and retires the old (the retrying client holds the `requestId`). The status token is 192 random bits (base64url).
- The Node test shim (`worker/test/d1-shim.ts`) runs the same SQL on real SQLite and `batch` inside a real `BEGIN/COMMIT/ROLLBACK`, synchronously (no interleaving inside a batch), and tests race N parallel requests (`Promise.all`) for one slot, manual vs public, private vs visit, and private vs private.
- Request-level interleaving (two Workers isolates handling requests at once) is covered by the conditional statements; if D1 ever executed two statements truly in parallel on one database the unique indexes above would still prevent double bookings.

## Completion and customer history

`complete` (one batch) marks the appointment `completed` with `amount_cents` = the given amount, or **NULL** when absent/null (never 0, never the listed price), then records the job in the existing history: if the linked inquiry has no completion data (and, for community jobs, belongs to the same partnership), the existing completion fields are written on it and its status becomes `completed`; otherwise a **new manual inquiry row** is created (same contact, same `partner_id`) so customer history, the CSV export and partnership revenue (sum of actual amounts of completed rows attributed to the partner, unchanged `partnerActivity` query) work as before. `inquiries.completion_appointment_id` is UNIQUE, so retries and double taps (same or different `idempotencyKey`) never add a second row; a repeated call on a completed appointment returns it unchanged. `completed_on` is the appointment's local date, or today if that is still in the future.

Customers: private bookings find an existing customer by **normalized phone** (never by name) or create one (`origin: manual`); an existing website inquiry given by `inquiryId` moves `new/contacted/quoted -> agreed`. A requested quote date on a website inquiry is not an appointment. Resident requests create/link a `quote` customer with `partner_id` = the partnership and `lead_source: partner`.

## Retention and deletion

- `purgeExpired` (scheduled) in `days` mode: aged `completed/closed` inquiries are removed **unless** they have a `requested/confirmed` appointment or are a partnership with a `proposed/confirmed` visit; terminal appointments (`completed/canceled/not_proceeding`), past blocks and terminal visits (`completed/closed/canceled`) older than the retention cutoff are deleted. `requested`/`confirmed` appointments and `proposed`/`confirmed` visits are **never** deleted because of age. `indefinite` mode deletes nothing.
- In every mode, status links stop working 30 days after the visit ends (`token_hash` cleared by the purge, and refused at read time).
- Deleting a customer deletes their appointments (a booked slot is freed; their status link becomes the generic "unavailable"). Deleting a partnership is refused with 409 `bad_state` while it has `proposed/confirmed` visits; otherwise its visits and their appointments are deleted with it. No orphan rows remain (tested).
- Audit rows (`visit_create/confirm/close/cancel`, `community_activate`) hold only an action, an opaque reference and a short non-personal note.

## Limits and costs

- Validation caps: request bodies 8 KB; at most 24 slots per visit, window at most 12 h; schedule range at most 62 days; visit list 60; public community page 12 visits.
- A schedule read costs 2 queries + 1 per visit batch + the 2 lazy-expiry statements; a resident request costs about 4-8 statements. D1 per-query bound-parameter limits apply (code keeps every statement well under them). Free-tier request/row-read/row-write quotas for D1 and Workers: **verify in the Cloudflare dashboard** before relying on any estimate; none is claimed here.

## NOT verified

- Real D1 behaviour under true concurrency (single-writer serialization, batch atomicity, `meta.changes` for `INSERT ... SELECT`), D1 limits and the free-tier quotas: all tests run on Node's SQLite through the shim.
- Real Cloudflare: Access, Turnstile, Workers Static Assets handling of `/community/` and `/community/index.html` (the shell fetch tries both), Pages `_redirects` semantics, Workers Builds environment variables (see the schema gate in `docs/MIGRATION-HANDOFF.md`).
- Nothing was deployed, applied to a remote database or pushed.
