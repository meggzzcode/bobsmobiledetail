# Database (Cloudflare D1)

Schema: `worker/migrations/0001_init.sql`; tables `inquiries`, `push_subscriptions`, `notification_log`, `rate_events`. Rollback script: `worker/migrations/rollback/0001_down.sql` (drops all four tables — destroys data).

- Apply: `npx wrangler d1 migrations apply bobs-inquiries --remote`.
- New change = new numbered file (`0002_…sql`); never edit an applied migration.
- Backup: `npx wrangler d1 export bobs-inquiries --remote --output backup.sql` (store it privately, it contains customer data). D1 Time Travel point-in-time restore exists; its retention on the free plan is UNCONFIRMED.
- Retention: a daily cron deletes finished inquiries older than `RETENTION_DAYS` (default 365, minimum 30) and stale rate-limit rows.
- Tested locally against SQLite via `worker/test/d1-shim.ts`; not run against real D1.
