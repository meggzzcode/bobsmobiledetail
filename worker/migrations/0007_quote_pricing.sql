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
