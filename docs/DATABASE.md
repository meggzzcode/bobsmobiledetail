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
- Backfill note: organization names containing non-ASCII whitespace (e.g. non-breaking space) may not fold identically for rows backfilled by SQL; new rows are normalized in code.

## Outbound leads and partnership pipeline (migration `0004_outbound_leads.sql`, NOT yet applied anywhere)

Additive and backward compatible: every existing row is kept (it becomes `origin='website'`, no source, stage, follow-up or link). Rollback: `worker/migrations/rollback/0004_down.sql` (drops the new columns and indexes, rebuilds `audit_log` with the old actions; inquiries remain). Not run against real D1; exercised against SQLite through `worker/test/d1-shim.ts` (including a backfill test using `upTo`).

- New `inquiries` columns: `origin` (`website` default | `manual`), `lead_source` (fixed list id or empty), `lead_source_note` (short free text, max 80), `follow_up_date` (YYYY-MM-DD or NULL), `partner_stage` (nullable), `partner_arrangement` (max 500), `partner_log` (JSON `[{at,text}]`, max 30 entries of 500 chars, timestamped by the Worker), `partner_service_days` (JSON `[{date,note}]`, max 20), `partner_link_code` (nullable, unique when set), `partner_id` (nullable reference to a partnership row; no foreign key).
- Reference ids: website `Q-`/`P-` plus 8 characters; owner-added `QM-`/`PM-` plus 8 characters, so the origin is visible in the id.
- Stages: Prospect identified, Outreach sent, In conversation, Interested, Service day agreed, Active partnership, Not proceeding. `partner_stage` is separate from `status`. When `partner_stage` is NULL the app displays a default from status: Closed -> Not proceeding, Appointment agreed -> Service day agreed, anything else -> In conversation. Manual partnerships start at Prospect identified. Choosing a stage in the same update also moves status when the update does not set one: Not proceeding -> Closed (Completed stays), Service day agreed -> Appointment agreed, other stages reopen a New/Closed record to Contacted. Follow-ups never appear for Completed or Closed records.
- Attribution: `partner_id` links a customer inquiry to a partnership. Deleting a partnership sets matching `partner_id` values to NULL in the same batch; customer rows are kept. Actual revenue on a partnership is the sum of `completed_amount_cents` of its COMPLETED customer inquiries only.
- Quote-link code: 10 random characters (no look-alike letters), generated, regenerated or revoked per partnership by the owner. The public quote payload may carry an optional `partnerRef`; the Worker resolves it to a partnership, stores only `partner_id` on the new inquiry, and ignores unknown or revoked codes silently.
- `audit_log` actions now: `delete_inquiry`, `export_csv`, `create_inquiry`, `partner_link_code` (reference and a non-personal note only).
- Owner API additions: `POST /api/owner/inquiries` (create; 201 new, 200 duplicate `submission_id`, 422 with field errors), `GET /api/owner/inquiries/:id/partner` (associated customers, completed services, revenue), `POST|DELETE /api/owner/inquiries/:id/link-code`, `origin` list filter; PATCH accepts stage, follow-up, arrangement, log and service-day fields. CSV adds Added by, Lead source, Follow-up date, Stage columns.
