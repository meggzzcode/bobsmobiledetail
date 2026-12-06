# Migration and release process (browser-only, reusable for every client site)

This is the permanent process for changing a client's database and Worker safely. It applies to this site and to every future client site built from the same foundation. Nothing here is run by an agent against a client's account: the owner (or Cowork acting in the browser with the owner's authorization) pastes the SQL in the Cloudflare dashboard.

## Rules

1. **Expand, then contract.** A migration only ADDS (tables, nullable or defaulted columns, indexes). It never drops or renames something the currently deployed Worker still reads. Removing the old thing is a later, separate migration after no deployed Worker uses it ("contract").
2. **Schema first, code second.** Apply the migration to the database, verify it, and only then deploy the Worker that needs it. A new Worker against an old database is the dangerous order.
3. **Backward compatible.** The previous Worker must keep working against the new schema (that is what makes "schema first" safe and rollback of the Worker possible).
4. **Schema-version guard.** The database carries `schema_meta.version` (from migration `0005`); the Worker carries `REQUIRED_SCHEMA` (`worker/src/schema.ts`). If the database is behind, the Worker answers **503 `temporarily_unavailable` / `schema_outdated`** and writes nothing. So a mistaken order degrades to "try again shortly" instead of half-written data. Every migration ends with `UPDATE schema_meta SET version = <n> WHERE id = 1;` and bumps `REQUIRED_SCHEMA` in the same release. (A Worker older than this guard has no such protection: apply migrations BEFORE any deploy that triggers it.)
5. **One release bundle.** Each release hands over ONE bundle: the migration file(s), the exact SQL to paste in order, verification queries, rollback SQL, and the acceptance checklist. Nothing is pushed or deployed from it until the owner says the migrations are applied and verified.
6. **Per-client environment.** Every client has its own D1 database, Worker, secrets and variables in the client's own Cloudflare account. A migration is applied to each client database separately and recorded in that client's own log. Never point one client's Worker at another client's database; never copy staging values into production.
7. **Acceptance gating.** A migration is "done" only after (a) the verification queries match, (b) the Worker's health report (`GET /api/owner/health`) shows `schema.ok: true` at the required version, (c) the acceptance checklist passes on staging. Production is changed only after staging passed and the owner approved in writing.
8. **Never edit an applied migration.** A fix is a new numbered file. Never apply files out of order. Rollback files live in `worker/migrations/rollback/` and are for emergencies; they can destroy data (read the header first).
9. **Workers Builds deploys automatically.** On staging, every push to the connected branch builds and deploys the Worker (see `docs/STAGING.md`). So the migration must be applied BEFORE the commit that needs it is pushed or merged. The schema guard turns a mistake into a temporary 503, never into data loss.
10. **Back up first.** Before any production migration: D1 console `SELECT count(*) FROM inquiries;` (note it), and export or confirm a recent backup (`wrangler d1 export`, or the dashboard export where offered; D1 Time Travel point-in-time restore exists, retention on the free plan UNCONFIRMED).

## Where am I? (run first, in the D1 console of THE DATABASE YOU ARE CHANGING)

```sql
SELECT
  (SELECT count(*) FROM pragma_table_info('inquiries') WHERE name = 'phone_norm') AS has_0003,
  (SELECT count(*) FROM pragma_table_info('inquiries') WHERE name = 'origin')     AS has_0004,
  (SELECT count(*) FROM sqlite_master WHERE type = 'table' AND name = 'schema_meta') AS has_0005,
  (SELECT count(*) FROM inquiries) AS inquiry_rows;
```

`has_0003`, `has_0004`, `has_0005` are 1 when that migration is already applied. Apply only the missing ones, **in number order** (0001 and 0002 are the base tables and are assumed present). Write down `inquiry_rows`.

## How to apply (preferred: Wrangler's migration runner; console paste is a fallback)
Cowork's 2026-12-03 inspection found `d1_migrations` holds only `0001` and `0002`. **Use the runner**, because it records each file in `d1_migrations`; text pasted into the D1 console is not recorded, so a later runner call would then try to re-add the same columns and fail. Also, a rendered GitHub page collapses repeated spaces, so SQL copied from it corrupts the `org_norm` backfill (it replaces runs of spaces): always use the exact file from a checkout of the branch.

In a cloud terminal (e.g. a Codespace) on the branch checkout, no push needed:
1. `git pull`
2. Read-only: `npx wrangler@4.170.0 d1 migrations list DB -c worker/wrangler.staging.toml --remote` (shows the pending files).
3. Take a recovery point first (D1 Time Travel bookmark; the 2026-12-03 bookmark is `0000000f-00000000-00005136-24cb62aef6f63f457f17a3680040d426`, restore window 7 days).
4. Apply: `npx wrangler@4.170.0 d1 migrations apply DB -c worker/wrangler.staging.toml --remote` (applies every pending file in number order and records each).
5. Verify with the queries under each migration below and `GET /api/owner/inquiries` returns 200.

Because every push to the connected branch auto-deploys, optionally set Worker > Settings > Builds > "Disable builds" first (reversible; keeps the GitHub connection) and re-enable afterwards. Do NOT roll the Worker back to an earlier version on staging: earlier versions were built with submissions enabled, so a rollback would silently reopen them. Roll forward by applying the migration instead.

Console paste (only if the runner is unavailable): paste the file from a checkout (not from the rendered web page) one statement at a time, then record the file name in `d1_migrations` by hand or accept that the runner must not be used for that file afterwards.

## Migration 0003 — customer history (adds `phone_norm`, `email_norm`, `org_norm`, completion columns, `audit_log`)

SQL (the exact contents of `worker/migrations/0003_customer_history.sql`):

```sql
-- Customer search, service history and audit trail. ADDITIVE and backward compatible:
-- existing rows are preserved and backfilled; no existing column is changed or dropped.
-- Apply (only with the owner's go-ahead): wrangler d1 migrations apply bobs-inquiries --remote
-- Rollback: worker/migrations/rollback/0003_down.sql (drops only what this file adds).

-- Normalized lookup columns (filled by the Worker on every new inquiry; backfilled below).
ALTER TABLE inquiries ADD COLUMN phone_norm TEXT NOT NULL DEFAULT '';  -- digits only, leading US "1" removed
ALTER TABLE inquiries ADD COLUMN email_norm TEXT NOT NULL DEFAULT '';  -- trimmed, lowercased
ALTER TABLE inquiries ADD COLUMN org_norm   TEXT NOT NULL DEFAULT '';  -- partnership organization: trimmed, lowercased, spaces collapsed

-- Optional service completion details (all NULL until the owner records them).
ALTER TABLE inquiries ADD COLUMN completed_service      TEXT;     -- what was actually done
ALTER TABLE inquiries ADD COLUMN completed_amount_cents INTEGER;  -- amount actually charged, in cents (>= 0)
ALTER TABLE inquiries ADD COLUMN completed_on           TEXT;     -- YYYY-MM-DD
ALTER TABLE inquiries ADD COLUMN completion_notes       TEXT;

-- Backfill existing rows. Phones were validated to contain only digits, spaces ( ) + . - so these replaces are complete.
UPDATE inquiries SET phone_norm =
  replace(replace(replace(replace(replace(replace(phone, ' ', ''), '(', ''), ')', ''), '-', ''), '.', ''), '+', '');
UPDATE inquiries SET phone_norm = substr(phone_norm, 2)
  WHERE length(phone_norm) = 11 AND substr(phone_norm, 1, 1) = '1';
UPDATE inquiries SET email_norm = lower(trim(email));
UPDATE inquiries SET org_norm =
  lower(trim(replace(replace(replace(replace(COALESCE(json_extract(details, '$.org'), ''), '  ', ' '), '  ', ' '), '  ', ' '), '  ', ' ')))
  WHERE kind = 'partnership';

CREATE INDEX idx_inquiries_phone_norm ON inquiries (phone_norm);
CREATE INDEX idx_inquiries_email_norm ON inquiries (email_norm);
CREATE INDEX idx_inquiries_org_norm   ON inquiries (org_norm);

-- Audit trail for sensitive owner actions. Holds NO customer data: only an action name, the
-- opaque inquiry reference (e.g. Q-7K3M9XQA) and a timestamp. Survives deletion of the inquiry on purpose.
CREATE TABLE audit_log (
  id     INTEGER PRIMARY KEY AUTOINCREMENT,
  at     TEXT NOT NULL,
  action TEXT NOT NULL CHECK (action IN ('delete_inquiry','export_csv')),
  ref    TEXT NOT NULL DEFAULT '',   -- inquiry reference, or '' for an export
  detail TEXT NOT NULL DEFAULT ''    -- short non-personal note, e.g. kind/status or row count
);
CREATE INDEX idx_audit_at ON audit_log (at);
```

Verify:

```sql
SELECT count(*) AS rows_now FROM inquiries;                                   -- equals inquiry_rows
SELECT count(*) AS with_phone FROM inquiries WHERE phone <> '' AND phone_norm <> '';  -- equals rows that have a phone
SELECT name FROM sqlite_master WHERE name IN ('audit_log','idx_inquiries_phone_norm'); -- both listed
```

Rollback: `worker/migrations/rollback/0003_down.sql` (destroys completion details and the audit trail).

## Migration 0004 — outbound leads and partnerships (adds `origin`, `lead_source`, `partner_*`, `follow_up_date`; rebuilds `audit_log`)

SQL (the exact contents of `worker/migrations/0004_outbound_leads.sql`):

```sql
-- Outbound lead + partnership management. ADDITIVE and backward compatible: every existing row is
-- preserved (it becomes origin 'website' with no source/stage/follow-up); no existing column changes meaning.
-- Apply (only with the owner's go-ahead): wrangler d1 migrations apply bobs-inquiries --remote
-- Rollback: worker/migrations/rollback/0004_down.sql

-- Where the record came from. Old rows are website submissions.
ALTER TABLE inquiries ADD COLUMN origin TEXT NOT NULL DEFAULT 'website' CHECK (origin IN ('website','manual'));
ALTER TABLE inquiries ADD COLUMN lead_source      TEXT NOT NULL DEFAULT '';  -- fixed list id (src/shared/outbound.ts) or ''
ALTER TABLE inquiries ADD COLUMN lead_source_note TEXT NOT NULL DEFAULT '';  -- short free text (<= 80)
ALTER TABLE inquiries ADD COLUMN follow_up_date   TEXT;                      -- YYYY-MM-DD, NULL = none

-- Partnership pipeline (partnership rows only). NULL = never set; the app then DISPLAYS a default
-- derived from status. Separate from `status`, which keeps its meaning and filters.
ALTER TABLE inquiries ADD COLUMN partner_stage TEXT
  CHECK (partner_stage IS NULL OR partner_stage IN
    ('prospect','outreach_sent','in_conversation','interested','service_day_agreed','active','not_proceeding'));
ALTER TABLE inquiries ADD COLUMN partner_arrangement  TEXT NOT NULL DEFAULT '';    -- agreed arrangements (<= 500)
ALTER TABLE inquiries ADD COLUMN partner_log          TEXT NOT NULL DEFAULT '[]';  -- JSON [{at,text}] conversation notes (<= 30)
ALTER TABLE inquiries ADD COLUMN partner_service_days TEXT NOT NULL DEFAULT '[]';  -- JSON [{date,note}] previous service days (<= 20)

-- Opaque random quote-link code (10 chars) the owner generates for ONE partnership; NULL = none/revoked.
ALTER TABLE inquiries ADD COLUMN partner_link_code TEXT;
CREATE UNIQUE INDEX idx_inquiries_partner_link_code ON inquiries (partner_link_code) WHERE partner_link_code IS NOT NULL;

-- Attribution: a customer record points at the partnership row that referred it. No foreign key on
-- purpose: deleting a partnership NULLs these links in application code; customer rows are never deleted with it.
ALTER TABLE inquiries ADD COLUMN partner_id TEXT;
CREATE INDEX idx_inquiries_partner_id ON inquiries (partner_id) WHERE partner_id IS NOT NULL;
CREATE INDEX idx_inquiries_follow_up ON inquiries (follow_up_date) WHERE follow_up_date IS NOT NULL;
CREATE INDEX idx_inquiries_origin ON inquiries (origin);

-- audit_log: allow the new owner actions. SQLite cannot alter a CHECK, so the table is rebuilt
-- with every existing row copied unchanged. Still no customer data: action, opaque reference, short note.
CREATE TABLE audit_log_new (
  id     INTEGER PRIMARY KEY AUTOINCREMENT,
  at     TEXT NOT NULL,
  action TEXT NOT NULL CHECK (action IN ('delete_inquiry','export_csv','create_inquiry','partner_link_code')),
  ref    TEXT NOT NULL DEFAULT '',
  detail TEXT NOT NULL DEFAULT ''
);
INSERT INTO audit_log_new (id, at, action, ref, detail) SELECT id, at, action, ref, detail FROM audit_log;
DROP TABLE audit_log;
ALTER TABLE audit_log_new RENAME TO audit_log;
CREATE INDEX idx_audit_at ON audit_log (at);
```

Verify:

```sql
SELECT count(*) AS rows_now FROM inquiries;                                  -- unchanged
SELECT count(*) AS new_cols FROM pragma_table_info('inquiries')
  WHERE name IN ('origin','lead_source','follow_up_date','partner_stage','partner_id','partner_link_code'); -- 6
SELECT origin, count(*) FROM inquiries GROUP BY origin;                       -- every old row is 'website'
SELECT sql LIKE '%create_inquiry%' AS audit_ok FROM sqlite_master WHERE name = 'audit_log'; -- 1
```

Rollback: `worker/migrations/rollback/0004_down.sql` (destroys origin, sources, stages, notes, link codes and attribution).

## Migration 0005 — settings, schema version, organization-name fix

SQL (the exact contents of `worker/migrations/0005_settings_schema.sql`; the long `UPDATE` is one statement):

```sql
-- Owner settings, schema-version guard and organization-name normalization fix.
-- ADDITIVE and backward compatible: no existing column is changed or dropped, every row is preserved,
-- and the previous Worker version keeps working against this schema (expand/contract: this is the "expand").
-- Apply (only with the owner's go-ahead): wrangler d1 migrations apply <database> --remote
--   or paste this file into the Cloudflare dashboard D1 console (see docs/MIGRATION-HANDOFF.md).
-- Rollback: worker/migrations/rollback/0005_down.sql

-- Owner-editable settings (currently: data-retention policy) and last-known Turnstile outcome.
-- NO customer data. An absent row means "use the Worker's environment variable", so applying this
-- migration changes no behaviour by itself.
CREATE TABLE settings (
  key        TEXT PRIMARY KEY,
  value      TEXT NOT NULL,
  updated_at TEXT
);

-- Schema version the database is at. The Worker refuses database-backed requests (503, schema_outdated)
-- when this is lower than the version it was built for, instead of failing half-way through a write.
-- Every future migration ends with:  UPDATE schema_meta SET version = <its number> WHERE id = 1;
CREATE TABLE schema_meta (
  id      INTEGER PRIMARY KEY CHECK (id = 1),
  version INTEGER NOT NULL
);
INSERT INTO schema_meta (id, version) VALUES (1, 5);

-- Organization-name normalization, corrected so SQL and the TypeScript normalizer (normalizeOrg in
-- src/shared/normalize.ts) agree exactly: ASCII lowercase; every whitespace character (tab, newline,
-- NBSP, other Unicode spaces) becomes one space; runs of spaces collapse to one; punctuation around the
-- name is stripped. Re-derives org_norm for EVERY row from details.org, so existing records stay searchable.
-- (char(1)/char(2) collapse any run of spaces to one: " " -> 1,2 ; "2,1" -> removed ; "1,2" -> " ".)
UPDATE inquiries SET org_norm =
  trim(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(lower(CASE WHEN json_valid(details) THEN COALESCE(json_extract(details, '$.org'),
    '') ELSE '' END), char(9), ' '), char(10), ' '), char(11), ' '), char(12), ' '), char(13), ' '), char(160),
    ' '), char(5760), ' '), char(8192), ' '), char(8193), ' '), char(8194), ' '), char(8195), ' '), char(8196),
    ' '), char(8197), ' '), char(8198), ' '), char(8199), ' '), char(8200), ' '), char(8201), ' '), char(8202),
    ' '), char(8232), ' '), char(8233), ' '), char(8239), ' '), char(8287), ' '), char(12288), ' '), char(65279),
    ' '), ' ', char(1) || char(2)), char(2) || char(1), ''), char(1) || char(2), ' '),
    ' .,;:!?"''()[]{}-_/\|*' || char(8220) || char(8221) || char(8216) || char(8217)
  );

-- audit_log: allow the new 'update_settings' action. SQLite cannot alter a CHECK, so the table is
-- rebuilt with every existing row copied unchanged. Still no customer data.
CREATE TABLE audit_log_new (
  id     INTEGER PRIMARY KEY AUTOINCREMENT,
  at     TEXT NOT NULL,
  action TEXT NOT NULL CHECK (action IN ('delete_inquiry','export_csv','create_inquiry','partner_link_code','update_settings')),
  ref    TEXT NOT NULL DEFAULT '',
  detail TEXT NOT NULL DEFAULT ''
);
INSERT INTO audit_log_new (id, at, action, ref, detail) SELECT id, at, action, ref, detail FROM audit_log;
DROP TABLE audit_log;
ALTER TABLE audit_log_new RENAME TO audit_log;
CREATE INDEX idx_audit_at ON audit_log (at);
```

Verify:

```sql
SELECT version FROM schema_meta WHERE id = 1;                                -- 5
SELECT count(*) AS settings_rows FROM settings;                              -- 0 (no behaviour change yet)
SELECT count(*) AS rows_now FROM inquiries;                                  -- unchanged
SELECT sql LIKE '%update_settings%' AS audit_ok FROM sqlite_master WHERE name = 'audit_log'; -- 1
SELECT count(*) AS orgs FROM inquiries WHERE org_norm <> '';                  -- partnerships with an organization
SELECT count(*) AS odd FROM inquiries WHERE org_norm LIKE '%  %' OR org_norm LIKE ' %' OR org_norm LIKE '% '; -- 0
```

Rollback: `worker/migrations/rollback/0005_down.sql`. Deploy a Worker built for schema 4 BEFORE rolling the database back (a schema-5 Worker answers 503 against a rolled-back database, by design).

## Release order for the current bundle (0003 + 0004 + 0005, then the Worker)

1. **Staging database** (`bobs-detail-db-staging`): run "Where am I?"; back up; apply the missing migrations in number order (0003, then 0004, then 0005), running each verification block after each one.
2. Confirm `SELECT version FROM schema_meta;` = 5.
3. **Only now** let the Worker deploy (merge/push; Workers Builds deploys automatically) or deploy by hand. Open `GET /api/owner/health` as the owner: `schema` must show `{version: 5, required: 5, ok: true}`, `database: "ok"`.
4. Run the staging acceptance checklist (`docs/STAGING.md`): submit a fictional quote, find it by name/phone/email, set Completed, check the new Completed/Closed filters, save a retention setting and confirm the audit row (`SELECT action, detail FROM audit_log ORDER BY id DESC LIMIT 3;` shows `update_settings`).
5. **Production database:** repeat 1-4 only after staging passed and the owner approved in writing. Production keeps `SUBMISSIONS_ENABLED`, `PUSH_ENABLED` and the other launch gates exactly as the owner set them; a migration never changes them.
6. Record, per client database: which migrations, when, by whom, the verification results, the Worker version live afterwards.

## If something goes wrong

- Public form shows "temporarily unavailable" and health shows `schema.ok: false`: the Worker is ahead of the database. Apply the missing migration (nothing was lost; no request was stored half-way).
- A migration statement fails with an error other than "already exists / duplicate column": stop, do not continue to the next file, report the exact error text (it contains no customer data). Use Time Travel or the export to restore if rows changed.
- The Worker misbehaves after deploy: roll the Worker back (Deployments > previous version). The schema is backward compatible, so the old Worker still works.

## What is verified

Locally only: unit tests and browser flows against an in-memory SQLite D1 shim that applies every migration file in order, including seeding a database at schema 0004, applying 0005 and checking existing rows remain searchable and linked (`worker/test/org-norm.test.ts`). The SQL embedded above is checked byte-for-byte against the migration files by a test, so this document cannot drift. **Not** verified against real Cloudflare D1, Access/session auth, Turnstile, Workers Builds or push delivery.

## Status log
- 2026-12-03 (Cowork, read-only): live Worker `9e028f54` built from `9055833` (Workers Builds on, production branch = the engineering branch, builds auto-deploy). It contains the customer-history code but staging D1 has only migrations 0001-0002: 0003 NOT applied, `/api/owner/inquiries` returns 500, submissions closed (503 disabled), 2 fictional rows preserved. Recovery bookmark taken. Resume pushes only after 0003 (and any later migration needed by the pushed code) is applied and verified.
- 2026-12-06 (owner): 0003 was applied by console paste, so `d1_migrations` has no row for it. Before using the runner, verify 0003 is fully applied (queries under Migration 0003), then record it: `INSERT INTO d1_migrations (name) VALUES ('0003_customer_history.sql');` (the name is the exact file name, including `.sql`). Check first with `SELECT name FROM d1_migrations;`. Then `d1 migrations list` should show only 0004 and 0005 pending. Never run the runner while 0003 is applied but unrecorded: it would re-run it and fail on duplicate columns (partial changes are possible).
