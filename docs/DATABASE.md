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
