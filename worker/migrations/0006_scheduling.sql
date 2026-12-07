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
