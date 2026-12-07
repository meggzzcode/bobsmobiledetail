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
  (SELECT count(*) FROM sqlite_master WHERE type = 'table' AND name = 'visits') AS has_0006,
  (SELECT count(*) FROM sqlite_master WHERE type = 'table' AND name = 'quotes') AS has_0007,
  (SELECT count(*) FROM inquiries) AS inquiry_rows;
```

`has_0003`, `has_0004`, `has_0005`, `has_0006`, `has_0007` are 1 when that migration is already applied. Apply only the missing ones, **in number order** (0001 and 0002 are the base tables and are assumed present). Write down `inquiry_rows`.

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
SELECT version FROM schema_meta WHERE id = 1;                                -- 5 (6 once 0006 is applied)
SELECT count(*) AS settings_rows FROM settings;                              -- 0 (no behaviour change yet)
SELECT count(*) AS rows_now FROM inquiries;                                  -- unchanged
SELECT sql LIKE '%update_settings%' AS audit_ok FROM sqlite_master WHERE name = 'audit_log'; -- 1
SELECT count(*) AS orgs FROM inquiries WHERE org_norm <> '';                  -- partnerships with an organization
SELECT count(*) AS odd FROM inquiries WHERE org_norm LIKE '%  %' OR org_norm LIKE ' %' OR org_norm LIKE '% '; -- 0
```

Rollback: `worker/migrations/rollback/0005_down.sql`. Deploy a Worker built for schema 4 BEFORE rolling the database back (a schema-5 Worker answers 503 against a rolled-back database, by design).

## Migration 0006 — scheduling (appointments, community visits; rebuilds `audit_log`; schema version 6)

Adds the `appointments` and `visits` tables, the community-settings columns on `inquiries` (on partnership rows), `inquiries.completion_appointment_id`, and widens the `audit_log` CHECK. Nothing existing is changed or dropped, so the previous Worker keeps working. Design and API: `docs/SCHEDULING-API.md`.

SQL (the exact contents of `worker/migrations/0006_scheduling.sql`):

```sql
-- Scheduling: owner-arranged appointments, time blocks and on-demand community visits.
-- ADDITIVE and backward compatible: no existing column or row is changed; the only rebuilt table is
-- audit_log (to widen its CHECK, same pattern as 0004/0005, every row copied). The previous Worker keeps
-- working against this schema (expand step). Apply BEFORE deploying the Worker that needs it.
-- Apply (only with the owner's go-ahead): wrangler d1 migrations apply <database> --remote
-- Rollback: worker/migrations/rollback/0006_down.sql

-- ---- Community settings live on the PARTNERSHIP row (inquiries.kind = 'partnership') ----
-- community_id is a stable random public id (generated once by the owner's "activate"), never derived from
-- the organization name, so renaming the organization never changes the public link. NULL = not activated.
ALTER TABLE inquiries ADD COLUMN community_id      TEXT;
ALTER TABLE inquiries ADD COLUMN community_enabled INTEGER NOT NULL DEFAULT 0;
ALTER TABLE inquiries ADD COLUMN public_name       TEXT NOT NULL DEFAULT '';  -- shown on public pages
ALTER TABLE inquiries ADD COLUMN public_work_area  TEXT NOT NULL DEFAULT '';  -- public
ALTER TABLE inquiries ADD COLUMN public_arrival    TEXT NOT NULL DEFAULT '';  -- public default arrival text
ALTER TABLE inquiries ADD COLUMN private_access    TEXT NOT NULL DEFAULT '';  -- OWNER ONLY (gate codes etc.)
ALTER TABLE inquiries ADD COLUMN permission_notes  TEXT NOT NULL DEFAULT '';  -- OWNER ONLY
ALTER TABLE inquiries ADD COLUMN utilities         TEXT NOT NULL DEFAULT '';  -- OWNER ONLY
ALTER TABLE inquiries ADD COLUMN address           TEXT NOT NULL DEFAULT '';  -- OWNER ONLY
-- Which appointment produced this row's completion (job record). UNIQUE: one completion row per appointment,
-- so repeated taps/retries can never create a duplicate completion.
ALTER TABLE inquiries ADD COLUMN completion_appointment_id TEXT;
CREATE UNIQUE INDEX idx_inquiries_community_id ON inquiries (community_id) WHERE community_id IS NOT NULL;
CREATE UNIQUE INDEX idx_inquiries_completion_appt ON inquiries (completion_appointment_id) WHERE completion_appointment_id IS NOT NULL;

-- ---- Community visits (a dated visit the owner proposes to a partnership) ----
-- All instants are UTC ISO strings with milliseconds (src/shared/scheduling.ts) so they compare as text.
CREATE TABLE visits (
  id              TEXT PRIMARY KEY,                        -- V-XXXXXXXX (owner API)
  public_id       TEXT NOT NULL UNIQUE,                    -- random id used in public URLs
  partner_id      TEXT NOT NULL,                           -- inquiries.id of the partnership (no FK, see 0004)
  status          TEXT NOT NULL DEFAULT 'proposed'
                  CHECK (status IN ('draft','proposed','confirmed','completed','closed','canceled')),
  close_reason    TEXT CHECK (close_reason IS NULL OR close_reason IN ('owner_closed','deadline','owner_canceled')),
  local_date      TEXT NOT NULL,                           -- YYYY-MM-DD (Georgia)
  start_at        TEXT NOT NULL,                           -- property window start (UTC)
  end_at          TEXT NOT NULL CHECK (end_at > start_at),
  deadline_at     TEXT NOT NULL,                           -- decision deadline (UTC)
  service_json    TEXT NOT NULL,                           -- snapshot of the community service at publish
  slots_json      TEXT NOT NULL,                           -- snapshot of the generated slots at publish
  public_arrival  TEXT NOT NULL DEFAULT '',
  rev             INTEGER NOT NULL DEFAULT 0,              -- bumped on every edit; guards bookings against a concurrent edit
  idempotency_key TEXT UNIQUE,
  created_at      TEXT NOT NULL,
  updated_at      TEXT NOT NULL,
  confirmed_at    TEXT,
  closed_at       TEXT
);
CREATE INDEX idx_visits_status_deadline ON visits (status, deadline_at);
CREATE INDEX idx_visits_partner ON visits (partner_id, start_at);
CREATE INDEX idx_visits_window ON visits (start_at, end_at);

-- ---- Appointments: private jobs, blocks, and one row per resident slot request in a community visit ----
CREATE TABLE appointments (
  id               TEXT PRIMARY KEY,                       -- A-XXXXXXXX
  kind             TEXT NOT NULL CHECK (kind IN ('private','community','block')),
  status           TEXT NOT NULL
                   CHECK (status IN ('requested','confirmed','completed','canceled','not_proceeding')),
  inquiry_id       TEXT,                                   -- customer record; NULL only for blocks
  visit_id         TEXT,                                   -- community appointments only
  slot_index       INTEGER,                                -- community appointments only
  start_at         TEXT NOT NULL,
  end_at           TEXT NOT NULL CHECK (end_at > start_at),
  local_date       TEXT NOT NULL,
  customer_name    TEXT NOT NULL DEFAULT '',               -- snapshot (owner views only)
  phone            TEXT NOT NULL DEFAULT '',               -- snapshot (owner views only)
  vehicle          TEXT NOT NULL DEFAULT '',
  vehicle_color    TEXT NOT NULL DEFAULT '',
  service          TEXT NOT NULL DEFAULT '',
  price_cents      INTEGER,                                -- agreed/published price snapshot; NOT revenue
  address          TEXT NOT NULL DEFAULT '',
  notes            TEXT NOT NULL DEFAULT '',
  amount_cents     INTEGER,                                -- actual amount charged; NULL = unknown (never 0/price)
  completed_at     TEXT,
  completion_key   TEXT,                                   -- idempotency key of the completion call
  public_ref       TEXT NOT NULL UNIQUE,                   -- BMD-XXXXX, shown to residents, authorizes nothing
  token_hash       TEXT UNIQUE,                            -- sha256 hex of the resident status token (token never stored)
  idempotency_key  TEXT UNIQUE,
  created_at       TEXT NOT NULL,
  updated_at       TEXT NOT NULL,
  CHECK (kind <> 'community' OR (visit_id IS NOT NULL AND slot_index IS NOT NULL)),
  CHECK (kind = 'block' OR inquiry_id IS NOT NULL)
);
CREATE INDEX idx_appointments_window ON appointments (start_at, end_at);
CREATE INDEX idx_appointments_inquiry ON appointments (inquiry_id);
CREATE INDEX idx_appointments_visit ON appointments (visit_id, status);
-- Backstop for slot uniqueness: one active appointment per (visit, slot). The conditional INSERT is the
-- primary guard; this index makes a double booking impossible even if that logic were bypassed.
CREATE UNIQUE INDEX idx_appointments_active_slot ON appointments (visit_id, slot_index)
  WHERE visit_id IS NOT NULL AND status IN ('requested','confirmed','completed');

-- audit_log: allow the new owner actions (rebuilt; every existing row copied unchanged; still no customer data).
CREATE TABLE audit_log_new (
  id     INTEGER PRIMARY KEY AUTOINCREMENT,
  at     TEXT NOT NULL,
  action TEXT NOT NULL CHECK (action IN ('delete_inquiry','export_csv','create_inquiry','partner_link_code','update_settings','visit_create','visit_confirm','visit_close','visit_cancel','community_activate')),
  ref    TEXT NOT NULL DEFAULT '',
  detail TEXT NOT NULL DEFAULT ''
);
INSERT INTO audit_log_new (id, at, action, ref, detail) SELECT id, at, action, ref, detail FROM audit_log;
DROP TABLE audit_log;
ALTER TABLE audit_log_new RENAME TO audit_log;
CREATE INDEX idx_audit_at ON audit_log (at);

UPDATE schema_meta SET version = 6 WHERE id = 1;
```

Verify:

```sql
SELECT version FROM schema_meta WHERE id = 1;                                -- 6
SELECT count(*) AS visit_rows FROM visits;                                   -- 0
SELECT count(*) AS appointment_rows FROM appointments;                       -- 0
SELECT count(*) AS community_cols FROM pragma_table_info('inquiries') WHERE name IN ('community_id','community_enabled','public_name','public_work_area','public_arrival','private_access','permission_notes','utilities','address','completion_appointment_id'); -- 10
SELECT sql LIKE '%visit_confirm%' AS audit6_ok FROM sqlite_master WHERE name = 'audit_log'; -- 1
SELECT count(*) AS rows_after_0006 FROM inquiries;                           -- unchanged
```

Rollback: `worker/migrations/rollback/0006_down.sql` (DESTROYS every appointment, block, visit and community setting; inquiry rows stay). Deploy a Worker built for schema 5 BEFORE rolling the database back.

## Migration 0007 — vehicle-specific quote pricing (snapshot + owner quotes; rebuilds `audit_log`; schema version 7)

Adds `inquiries.pricing_snapshot` / `inquiries.pricing_version` (what the customer saw, written once), the `quotes` table (the owner-prepared quote) and widens the `audit_log` CHECK (`quote_save`, `quote_communicate`). Nothing existing is changed or dropped, so the previous Worker keeps working (expand step). **Order: apply 0007 BEFORE deploying the Worker that needs it** (a schema-7 Worker answers 503 `schema_outdated` until then, and `scripts/check-schema-gate.mjs` stops the build). Design and contract: `docs/QUOTE-PRICING.md`.

SQL (the exact contents of `worker/migrations/0007_quote_pricing.sql`):

```sql
-- Vehicle-specific quote pricing: the immutable "what the customer saw" snapshot on each website inquiry, and
-- the owner-prepared quote. ADDITIVE and backward compatible: only new nullable columns, one new table, and
-- audit_log rebuilt to widen its CHECK (same pattern as 0004/0006, every row copied). The previous Worker keeps
-- working against this schema (expand step). Apply BEFORE deploying the Worker that needs it.
-- Apply (only with the owner's go-ahead): wrangler d1 migrations apply <database> --remote
-- Rollback: worker/migrations/rollback/0007_down.sql

-- JSON, versioned (src/shared/pricing.ts PricingSnapshot). Written once at submission, never updated.
-- NULL = a request made before vehicle-specific pricing, or an owner-added record.
ALTER TABLE inquiries ADD COLUMN pricing_snapshot TEXT;
-- Copy of snapshot.pricingVersion for support queries. NULL when there is no snapshot.
ALTER TABLE inquiries ADD COLUMN pricing_version  TEXT;

-- The owner-prepared quote: one row per inquiry, edited in place; the website estimate (snapshot) is untouched.
-- Money is integer cents; NULL = unknown/not set (never 0).
CREATE TABLE quotes (
  inquiry_id        TEXT PRIMARY KEY,                       -- inquiries.id (no FK, see 0004)
  status            TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','communicated')),
  service_id        TEXT NOT NULL DEFAULT '',               -- stable service id ('' = none)
  service_name      TEXT NOT NULL DEFAULT '',
  service_cents     INTEGER CHECK (service_cents IS NULL OR service_cents >= 0),
  extras_json       TEXT NOT NULL DEFAULT '[]',             -- [{id,name,cents|null}]
  additional_label  TEXT NOT NULL DEFAULT '',               -- additional work
  additional_cents  INTEGER CHECK (additional_cents IS NULL OR additional_cents >= 0),
  travel_cents      INTEGER CHECK (travel_cents IS NULL OR travel_cents >= 0),
  travel_override   INTEGER NOT NULL DEFAULT 0,             -- 1 = owner typed the travel amount over the computed fee
  travel_waived     INTEGER NOT NULL DEFAULT 0,             -- 1 = travel waived (fee 0)
  miles_one_way     REAL,                                   -- mileage inputs (NULL = not used)
  miles_basis       TEXT CHECK (miles_basis IS NULL OR miles_basis IN ('one-way','round-trip')),
  miles_included    INTEGER,
  miles_extra       INTEGER,
  miles_rate_cents  INTEGER,
  final_cents       INTEGER CHECK (final_cents IS NULL OR final_cents >= 0),  -- NULL until the quote is complete
  final_explicit    INTEGER NOT NULL DEFAULT 0,             -- 1 = owner typed an all-inclusive final amount
  customer_note     TEXT NOT NULL DEFAULT '',
  communicated_at   TEXT,
  revision          INTEGER NOT NULL DEFAULT 1,
  history_json      TEXT NOT NULL DEFAULT '[]',             -- [{revision,finalCents,communicatedAt}] (last 10)
  created_at        TEXT NOT NULL,
  updated_at        TEXT NOT NULL
);
CREATE INDEX idx_quotes_status ON quotes (status);

-- audit_log: allow the new owner actions (rebuilt; every existing row copied unchanged; still no customer data).
CREATE TABLE audit_log_new (
  id     INTEGER PRIMARY KEY AUTOINCREMENT,
  at     TEXT NOT NULL,
  action TEXT NOT NULL CHECK (action IN ('delete_inquiry','export_csv','create_inquiry','partner_link_code','update_settings','visit_create','visit_confirm','visit_close','visit_cancel','community_activate','quote_save','quote_communicate')),
  ref    TEXT NOT NULL DEFAULT '',
  detail TEXT NOT NULL DEFAULT ''
);
INSERT INTO audit_log_new (id, at, action, ref, detail) SELECT id, at, action, ref, detail FROM audit_log;
DROP TABLE audit_log;
ALTER TABLE audit_log_new RENAME TO audit_log;
CREATE INDEX idx_audit_at ON audit_log (at);

UPDATE schema_meta SET version = 7 WHERE id = 1;
```

Verify:

```sql
SELECT version FROM schema_meta WHERE id = 1;                                -- 7
SELECT count(*) AS quote_rows FROM quotes;                                   -- 0
SELECT count(*) AS snapshot_cols FROM pragma_table_info('inquiries') WHERE name IN ('pricing_snapshot','pricing_version'); -- 2
SELECT sql LIKE '%quote_communicate%' AS audit7_ok FROM sqlite_master WHERE name = 'audit_log'; -- 1
SELECT count(*) AS rows_after_0007 FROM inquiries;                           -- unchanged
```

Rollback: `worker/migrations/rollback/0007_down.sql` (DESTROYS every owner quote and every stored pricing snapshot; inquiry rows stay). Deploy a Worker built for schema 6 BEFORE rolling the database back.

## Pre-deployment schema gate (Workers Builds)

`scripts/check-schema-gate.mjs` reads the REAL database's `schema_meta.version` through the Cloudflare D1 REST API (read-only `SELECT`, plain `fetch`, no dependencies) and exits non-zero when it is lower than `REQUIRED_SCHEMA` in `worker/src/schema.ts`. Run as the first build step, a failure stops the build, so **the previous Worker stays live** instead of a new Worker being deployed against a database it cannot use. (The Worker's own runtime guard, rule 4, still protects any other path.)

**Wiring (done in the repository; mandatory release blocker).** `npm run build:staging` (`scripts/build-staging.mjs`) now runs the gate as its FIRST step, before the brand sync, publish gate, `vite build` and finalize. So the existing Workers Builds build command already enforces it, with no dashboard change:

```text
npm ci && npm run build:staging        # build command (unchanged); deploy command stays: npx wrangler@4.170.0 deploy -c worker/wrangler.staging.toml
```

(If Cowork prefers to run it as an explicit separate step, `npm ci && node scripts/check-schema-gate.mjs && npm run build:staging` is equivalent.) Proof it fails the build: `worker/test/csp-and-gate.test.ts` starts a local stand-in for the D1 API, runs the real CLI with a database at `REQUIRED_SCHEMA - 1` and asserts exit code 1 (the build step fails), at `REQUIRED_SCHEMA` exit 0, and with `GATE_STRICT=true` and no credentials exit 2; it also asserts the gate is the first step of `build:staging`.

**Plain checklist for Cowork (each release that adds a migration):**

1. Workers & Pages > the Worker > Settings > Builds > Build variables and secrets: add `CLOUDFLARE_API_TOKEN` (secret; a token that can READ D1) and `CLOUDFLARE_ACCOUNT_ID`. Do not paste them anywhere else.
2. Run the new migration on the real database FIRST (see the release order below), then confirm `SELECT version FROM schema_meta;` equals `REQUIRED_SCHEMA` (`worker/src/schema.ts`).
3. Push/merge. Open the build log: the first lines must say `[schema-gate] schema gate ok: database at N, Worker needs N.` A loud `SCHEMA GATE NOT RUN` warning means the credentials are missing (the build still passes until step 4).
4. Once step 3 has shown `schema gate ok` in a real build, set the build variable `GATE_STRICT=true` so a missing credential fails the build instead of warning.
5. Test the blocker once: with a database one version behind (or temporarily raising the required number on a branch that is not deployed), confirm the build FAILS and the previous Worker stays live. Record the date.

Inputs: `CLOUDFLARE_API_TOKEN` (a token that can read D1; build variable/secret), `CLOUDFLARE_ACCOUNT_ID` (falls back to `account_id` in `worker/wrangler.staging.toml`), the database id (read from `worker/wrangler.staging.toml`, override `D1_DATABASE_ID`). Behaviour:

| Situation                                                     | Result                                                               |
| ------------------------------------------------------------- | -------------------------------------------------------------------- |
| database version >= required                                  | exit 0, build continues                                              |
| database version < required (or no `schema_meta`)             | **exit 1**, build fails, previous Worker stays live                  |
| token/account/database id missing                             | loud warning, exit 0; with `GATE_STRICT=true` exit 2 (build fails)   |
| credentials present but the API call fails (401/403, network) | exit 2 (fails closed); `GATE_SOFT_FAIL=true` downgrades to a warning |

The token is never printed. **NOT verified** (cannot be checked from this repository): whether Workers Builds exposes `CLOUDFLARE_API_TOKEN`/`CLOUDFLARE_ACCOUNT_ID` to the build step (the build token Cloudflare creates for Workers Builds may not be exposed as an environment variable; you may need to add a dedicated build variable/secret), which token scope the D1 query endpoint requires (expected: D1 read; confirm in the dashboard), and that Workers Builds runs the build command exactly as written. Until the credentials are confirmed the gate only warns; turn on `GATE_STRICT=true` once a real build has shown `schema gate ok` in its log.

### Which deployment paths run the gate (audit, `docs/AUDIT-BACKEND.md` F-72)

| Path                                                                            | Gate?                                                                                                                                                                                                                                                                                      | Notes                                                                                                                                                                                                 |
| ------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Workers Builds (`npm run build:staging`, push to the engineering branch)        | YES, first step. Warns only (exit 0) while credentials are absent, unless `GATE_STRICT=true`                                                                                                                                                                                               | Set `GATE_STRICT=true` as a build variable once one real build has shown `schema gate ok`.                                                                                                            |
| `npm run deploy:staging` (new)                                                  | YES, twice: `predeploy:staging` runs `check-schema-gate.mjs --strict` (missing credentials FAIL), then `build:staging` runs it again                                                                                                                                                       | Runs the pinned `wrangler@4.170.0 deploy -c worker/wrangler.staging.toml` only after both pass. Needs `CLOUDFLARE_API_TOKEN` (D1 read) exported locally.                                              |
| `npm run setup:staging` (operator script)                                       | Applies pending migrations BEFORE it deploys, so it cannot ship ahead of the database. Its build step runs the gate too, which only matters if `CLOUDFLARE_API_TOKEN` is exported: do NOT export it for setup (an old database would then stop the build before the script can migrate it) | Uses wrangler login, not the REST token.                                                                                                                                                              |
| `npm run build`, `build:static`, `build:dev`, `preview`                         | NO, by design: they build the static site only and never deploy a Worker                                                                                                                                                                                                                   | Cloudflare Pages deploys the static output from Git.                                                                                                                                                  |
| GitHub workflows (`ensure-ids`, `process-media`)                                | NO, by design: they never deploy; a test (`worker/test/audit-deploy.test.ts`) fails if a workflow mentions wrangler                                                                                                                                                                        | They commit content only.                                                                                                                                                                             |
| A hand-typed `npx wrangler deploy ...` (or the dashboard "Deploy" / "Rollback") | **BYPASSES the gate. Cannot be closed from the repository.**                                                                                                                                                                                                                               | Use `npm run deploy:staging` instead. The Worker's own runtime guard (503 `schema_outdated`, nothing written) is the backstop; a rollback to an older Worker is safe because migrations are additive. |

### Safe verification (rehearsal) against the REAL database: `--require <n>`

The gate can be pointed at a different required number for a LOCAL run. It issues the same single read-only `SELECT version FROM schema_meta WHERE id = 1`; nothing is written, nothing is deployed, the Worker source is not touched.

```text
export CLOUDFLARE_API_TOKEN=...            # D1 read token, local shell only
node scripts/check-schema-gate.mjs --require 1     # database >= 1: must print "REHEARSAL schema gate ok", exit 0   (proves the token, account and database id work)
node scripts/check-schema-gate.mjs --require 99    # database <  99: must print "REHEARSAL SCHEMA GATE FAILED", exit 1  (proves the gate WOULD block a Worker that needs a newer schema)
node scripts/check-schema-gate.mjs --strict        # real number, missing credentials fail (exit 2)
```

Every rehearsal line is labelled `REHEARSAL` and says it does not authorise a deployment. `GATE_REQUIRED=<n>` is the same override, but `npm run build:staging` refuses to run (exit 2) while it is set, so a stray variable can never weaken a real build. A non-numeric value exits 2.

## Release order for the current bundle (0003 through 0007, then the Worker)

1. **Staging database** (`bobs-detail-db-staging`): run "Where am I?"; take a recovery bookmark (D1 Time Travel); apply the missing migrations in number order (0003, 0004, 0005, then **0006, then 0007**), running each verification block after each one. Each is applied once (the runner records it in `d1_migrations`); re-running one fails loudly on "duplicate column" and changes nothing (tested).
2. Confirm `SELECT version FROM schema_meta;` = 7 (`REQUIRED_SCHEMA`).
3. **Only now** let the Worker deploy (merge/push; Workers Builds deploys automatically) or deploy by hand. Open `GET /api/owner/health` as the owner: `schema` must show `{version: 6, required: 6, ok: true}`, `database: "ok"`.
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

- 2026-12-07 (audit, local only): migrations 0001-0007 verified consecutive with a rollback each and `REQUIRED_SCHEMA = 7`; data seeded at every schema 1-6 survives the remaining migrations (`worker/test/audit-deploy.test.ts`). Gate rehearsal flag `--require <n>` and `npm run deploy:staging` added; full hosted procedure: `docs/HOSTED-ACCEPTANCE.md`.
