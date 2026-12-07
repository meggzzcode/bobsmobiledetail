# Database (Cloudflare D1)

Schema: `worker/migrations/0001_init.sql`; tables `inquiries`, `push_subscriptions`, `notification_log`, `rate_events`. Rollback script: `worker/migrations/rollback/0001_down.sql` (drops all four tables — destroys data).

- Apply: `npx wrangler d1 migrations apply bobs-inquiries --remote`.
- New change = new numbered file (`0002_…sql`); never edit an applied migration.
- Backup: `npx wrangler d1 export bobs-inquiries --remote --output backup.sql` (store it privately, it contains customer data). D1 Time Travel point-in-time restore exists; its retention on the free plan is UNCONFIRMED.
- Retention: a daily cron deletes finished inquiries older than `RETENTION_DAYS` (default 365, minimum 30) and stale rate-limit rows.
- Tested locally against SQLite via `worker/test/d1-shim.ts`; not run against real D1.

## Customer search, history and retention (migration `0003_customer_history.sql`, NOT yet applied anywhere)

Additive and backward compatible: existing rows are kept and backfilled. Rollback: `worker/migrations/rollback/0003_down.sql` (drops the new columns/table; inquiries remain).

- New `inquiries` columns: `phone_norm` (digits only, leading US `1` removed), `email_norm` (trimmed, lowercased), `org_norm` (partnership organization, case/space-folded) with indexes; nullable `completed_service`, `completed_amount_cents` (integer cents, 0 to $100,000), `completed_on` (YYYY-MM-DD), `completion_notes`. Original inquiry fields are never changed by completion details.
- New table `audit_log` (action, opaque inquiry reference, timestamp, non-personal note such as `quote/new`). It holds no customer data and is kept after the inquiry is deleted. Actions: `delete_inquiry`, `export_csv`.
- Owner API (all owner-authenticated): `GET /api/owner/inquiries?q=&filter=&kind=&limit=&offset=` (searches ALL records, page size max 100, parameterized, LIKE wildcards escaped; without those parameters the old newest-200 list is returned), `GET /api/owner/inquiries/:id/history` (same phone/email, or same organization for partnerships; never name alone; max 20), `PATCH` accepts `completion` (only on a Completed inquiry), `DELETE` (Origin + `X-Requested-With: manager`, audited), `GET /api/owner/export.csv`.
- Retention: `RETENTION_MODE` = `days` (default, also used for any unrecognized value) keeps today's behavior: completed/closed inquiries are deleted after `RETENTION_DAYS`. `indefinite` disables automatic inquiry expiry; use only after the owner approves that policy in writing. In BOTH modes the scheduled job still deletes expired login sessions and rate-limit rows. No wrangler value was changed; set `RETENTION_MODE` yourself only when approved.
- Backfill note: organization names containing non-ASCII whitespace (e.g. non-breaking space) did not fold identically for rows backfilled by this migration's SQL. **Fixed by migration `0005`**, which re-derives `org_norm` for every row.

## Outbound leads and partnership pipeline (migration `0004_outbound_leads.sql`, NOT yet applied anywhere)

Additive and backward compatible: every existing row is kept (it becomes `origin='website'`, no source, stage, follow-up or link). Rollback: `worker/migrations/rollback/0004_down.sql` (drops the new columns and indexes, rebuilds `audit_log` with the old actions; inquiries remain). Not run against real D1; exercised against SQLite through `worker/test/d1-shim.ts` (including a backfill test using `upTo`).

- New `inquiries` columns: `origin` (`website` default | `manual`), `lead_source` (fixed list id or empty), `lead_source_note` (short free text, max 80), `follow_up_date` (YYYY-MM-DD or NULL), `partner_stage` (nullable), `partner_arrangement` (max 500), `partner_log` (JSON `[{at,text}]`, max 30 entries of 500 chars, timestamped by the Worker), `partner_service_days` (JSON `[{date,note}]`, max 20), `partner_link_code` (nullable, unique when set), `partner_id` (nullable reference to a partnership row; no foreign key).
- Reference ids: website `Q-`/`P-` plus 8 characters; owner-added `QM-`/`PM-` plus 8 characters, so the origin is visible in the id.
- Stages: Prospect identified, Outreach sent, In conversation, Interested, Service day agreed, Active partnership, Not proceeding. `partner_stage` is separate from `status`. When `partner_stage` is NULL the app displays a default from status: Closed -> Not proceeding, Appointment agreed -> Service day agreed, anything else -> In conversation. Manual partnerships start at Prospect identified. Choosing a stage in the same update also moves status when the update does not set one: Not proceeding -> Closed (Completed stays), Service day agreed -> Appointment agreed, other stages reopen a New/Closed record to Contacted. Follow-ups never appear for Completed or Closed records.
- Attribution: `partner_id` links a customer inquiry to a partnership. Deleting a partnership sets matching `partner_id` values to NULL in the same batch; customer rows are kept. Actual revenue on a partnership is the sum of `completed_amount_cents` of its COMPLETED customer inquiries only.
- Quote-link code: 10 random characters (no look-alike letters), generated, regenerated or revoked per partnership by the owner. The public quote payload may carry an optional `partnerRef`; the Worker resolves it to a partnership, stores only `partner_id` on the new inquiry, and ignores unknown or revoked codes silently.
- `audit_log` actions now: `delete_inquiry`, `export_csv`, `create_inquiry`, `partner_link_code` (reference and a non-personal note only).
- Owner API additions: `POST /api/owner/inquiries` (create; 201 new, 200 duplicate `submission_id`, 422 with field errors), `GET /api/owner/inquiries/:id/partner` (associated customers, completed services, revenue), `POST|DELETE /api/owner/inquiries/:id/link-code`, `origin` list filter; PATCH accepts stage, follow-up, arrangement, log and service-day fields. CSV adds Added by, Lead source, Follow-up date, Stage columns.

## Settings, schema guard and organization names (migration `0005_settings_schema.sql`, NOT yet applied anywhere)

Additive and backward compatible: a Worker built for schema 4 keeps working against schema 5. Rollback: `worker/migrations/rollback/0005_down.sql` (drops `settings` and `schema_meta`, removes `update_settings` audit rows; inquiries and the corrected `org_norm` values stay).

- **`settings(key TEXT PRIMARY KEY, value TEXT NOT NULL, updated_at TEXT)`**: owner-editable settings and one operational record. Keys: `retention_mode` (`days` | `indefinite`), `retention_days` (integer 30..3650), `turnstile_last` (JSON `{class, at}`: the class of the last Turnstile verification, never a token). No customer data. **An absent row means "use the environment variable"**, so applying the migration changes no behaviour and the staging policy (`RETENTION_DAYS="30"`) stays in force until the owner saves a setting.
- **`schema_meta(id INTEGER PRIMARY KEY CHECK(id=1), version INTEGER NOT NULL)`**: one row, version `5`. Every future migration ends with `UPDATE schema_meta SET version = <n> WHERE id = 1;` and raises `REQUIRED_SCHEMA` in `worker/src/schema.ts` in the same release.
- **`audit_log`** is rebuilt (rows copied unchanged) to allow the action `update_settings` (detail is only `retention=days:365` or `retention=indefinite`).
- **`org_norm` correction.** Organization names are normalized identically in SQL (this migration's backfill) and TypeScript (`normalizeOrg`, `src/shared/normalize.ts`): ASCII lowercase; every whitespace character (space, tab, newline, NBSP, em/ideographic space, BOM) becomes one space and runs collapse; punctuation around the name (`.,;:!?"'()[]{}-_/\|*` and curly quotes) is stripped, inner punctuation is kept. Non-ASCII letters are not case-folded (SQLite `lower()` is ASCII-only; both sides agree). The backfill re-derives `org_norm` for EVERY row from `details.org`, so existing records stay searchable and the NBSP case noted under 0003 is fixed. Parity is proven by `worker/test/org-norm.test.ts`.

### Schema-version guard

The Worker answers database-backed requests with **503** `temporarily_unavailable` (field `error.reason: "schema_outdated"`, `Retry-After: 60`) when `schema_meta.version` is lower than `REQUIRED_SCHEMA` or the table is missing, instead of failing half-way through a write. Nothing is stored. `GET /api/owner/health` and `GET /api/owner/toolkit` still answer. A proven-current database is remembered per isolate (a version never decreases), so the check costs one tiny read per isolate.

### Public submission errors (`POST /api/inquiries`)

Every failure is `{ "ok": false, "error": { "code", "message" } }`; messages are generic and friendly, never echo input, secrets or internals. Rate limiting runs FIRST (before validation, Turnstile and storage). Operational logs hold the code only.

| HTTP | `error.code`              | When                                                                                                                                                                                                                                                                      |
| ---- | ------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 400  | `invalid_input`           | Malformed JSON, wrong envelope, or field errors (`error.fields` lists field NAMES only)                                                                                                                                                                                   |
| 403  | `verification_failed`     | Spam check failed (any reason: bad token, wrong secret, Cloudflare unreachable). The reason is never revealed                                                                                                                                                             |
| 429  | `rate_limited`            | Too many requests from one address; `Retry-After: 600`                                                                                                                                                                                                                    |
| 503  | `submissions_disabled`    | `SUBMISSIONS_ENABLED` is not `"true"`                                                                                                                                                                                                                                     |
| 503  | `temporarily_unavailable` | Database error or schema behind the Worker (`error.reason`: `schema_outdated` or `database_unavailable`); `Retry-After: 60`. Nothing was stored                                                                                                                           |
| 409  | `pricing_changed`         | The customer's pricing version or displayed estimate no longer matches the Worker's recomputation (or the selection is no longer valid). NOTHING is stored; the body carries `pricing` (version, updated estimate, removed extras, problems). See `docs/QUOTE-PRICING.md` |
| 409  | `conflict`                | A `submissionId` that was already used with DIFFERENT content (a true retry returns 200 with the first reference)                                                                                                                                                         |

Also unchanged: `origin` (403, wrong Origin), `unauthorized` (401, staging sign-in), `too_large` (413), `bad_type` (415). "Network error" is client side (the browser could not reach the Worker). `src/features/inquiry/submit.ts` maps codes to the form messages and falls back to the status for older Workers. A success (`200`/`201`, `{ok:true, reference}`) is returned only after the inquiry is durably stored; notification failure cannot undo it.

### Owner API additions

All owner-authenticated (Access JWT + allowlist in production, owner session on staging; reviewers and anonymous callers get 401 from the Worker; in production Cloudflare Access normally redirects a signed-out browser to its login page before the request reaches the Worker, so a 302 there is Access, not the Worker). Writes also need `Origin` and `X-Requested-With: manager`.

- `GET /api/owner/toolkit` returns `src/features/toolkit/clients/bobs-mobile-detail/pack.json` verbatim, `Cache-Control: no-store`. The pack is imported by the Worker bundle only; it must never appear in `.output/public` (`npm run check:public-output`).
- `GET /api/owner/settings` returns `{ ok, retention: { mode, days, source } }` (`source`: `env` or `owner`). `PUT /api/owner/settings` body `{ retentionMode: "days" | "indefinite", retentionDays?: 30..3650 }` (integer; unknown keys refused; `days` without a number keeps the days in force). Writes an `update_settings` audit row. The scheduled purge uses this effective policy; sessions, rate-limit rows are purged in every mode. `GET /api/owner/me` reports the effective `{mode, days}`.
- `GET /api/owner/health` returns `{ ok, checks, notes }`: `database`, `schema {version, required, ok}`, `turnstileSecret` (`configured` | `missing`), `turnstileVerify` (`not-tested` | `last-ok` | `last-failed`) with `turnstileLast {class, at}` (classes: `ok`, `token_rejected`, `secret_rejected`, `secret_missing`, `unreachable`, `bad_response`), `submissionsEnabled`, `pushEnabled`, `pushConfigured {vapidPublic, vapidPrivate, subject}` (booleans), `authMode`, `retention`. It never returns a secret value, length or fragment. **"configured" only means present, not valid**: `turnstileVerify` reflects the last real visitor check.

### Status filters (`GET /api/owner/inquiries?filter=`)

ONE definition: `src/shared/inquiry-filters.ts` (the Worker's SQL, the counts and Manager Home all use it; the demo Manager's `matchesInquiryFilter` is tested against it in `worker/test/audit-backend.test.ts`).

| filter id   | Selects                                                         | Manager label        |
| ----------- | --------------------------------------------------------------- | -------------------- |
| `all`       | every record (same as no filter)                                | All                  |
| `new`       | status `new`                                                    | New inquiries        |
| `follow-up` | `contacted`, `quoted` (an `agreed` record is NOT waiting)       | Needs a response     |
| `due`       | has a follow-up date on or before `today`, not completed/closed | Follow-ups due       |
| `arranged`  | `agreed`                                                        | Appointment arranged |
| `completed` | `completed`                                                     | Completed            |
| `closed`    | `closed` ONLY                                                   | Closed               |
| `finished`  | `completed` + `closed` (old meaning of `closed`; not a chip)    | (address only)       |
| `dated`     | has a follow-up date, not completed/closed (not a chip)         | (address only)       |

**An unsupported value is never "everything":** any other `filter` (including an empty one, other letter case, or `constructor`/`__proto__`), an unknown `kind` (only `all|quote|partnership`) or `origin` (only `all|website|manual`) answers **400 `invalid_filter`** on both the paged and the non-paged list. `today` is `YYYY-MM-DD` (Georgia); it defaults to the Worker's Georgia date.

Search responses carry `counts: { all, new, "follow-up", arranged, completed, closed, finished, dated, due }` (for the current search and kind, ignoring the chip itself); a chip's count always equals the `total` of the same filter, across every page (tested). `GET /api/owner/summary` carries `new`, `followUp`, `arranged`, `completed`, `finished`, `total` (its `closed` keeps the legacy completed + closed meaning) and equals the counts above.

### Deletion cascade (`DELETE /api/owner/inquiries/:id`, retention purge)

One atomic batch (all or nothing). **Deleted:** the inquiry; its appointments (a customer's, and for a partnership the appointments of its visits); a partnership's visits; the inquiry's owner quote draft/communicated quote; its notification-log rows. **Kept:** every OTHER inquiry (there is no separate customer table: a returning customer's history is the set of inquiries sharing a phone/email, so deleting one record only removes that record from the others' history); customers referred by a deleted partnership stay and only lose the link (`partner_id` NULL); the audit row (reference and `kind/status` only). **Blocked:** a partnership with a proposed/confirmed visit answers 409 `bad_state`. The retention purge skips any inquiry that still has a requested/confirmed appointment or proposed/confirmed visit. A customer with an upcoming confirmed appointment CAN be deleted by the owner (the Manager asks for confirmation): the appointment disappears with them. Deleting loses that customer's amounts and notes permanently; export first if needed.

### Phone links

`toE164(input)` (`scripts/phone.mjs`, re-exported with `telHref`/`smsHref` from `src/shared/phone.ts`) turns a US number (10 digits, or 11 with a leading 1, any punctuation) into `+1XXXXXXXXXX` for `tel:`/`sms:`; anything else returns `null` and no link is made. Display text keeps the `(770) 555-0100` format.
