-- Customer Opportunities: the owner's decisions about suggested follow-ups, and the per-customer promotional restriction.
-- ADDITIVE and backward compatible: two new tables, no existing column, row or constraint is changed (audit_log is NOT
-- rebuilt: these actions write no audit rows, and nothing is backfilled or invented). The previous Worker keeps working
-- against this schema (expand step). Apply BEFORE deploying the Worker that needs it.
-- Apply (only with the owner's go-ahead): wrangler d1 migrations apply <database> --remote
-- Rollback: worker/migrations/rollback/0008_down.sql
--
-- NO customer data lives here: only opaque ids, reason keys (category:record id:event date) and dates.
-- Owner settings (thresholds, categories on/off) are stored in the existing `settings` table under one key.

-- One row per reason key the owner acted on. A dismissed / reached_out / resolved key is never offered again;
-- a snoozed key is hidden until until_date. A new qualifying event has a new key, so it starts fresh.
CREATE TABLE opportunity_state (
  key         TEXT PRIMARY KEY,                       -- e.g. returning:Q-7K3M9XQA:2026-03-04
  inquiry_id  TEXT NOT NULL,                          -- the record the key names (deleted together with it)
  category    TEXT NOT NULL,
  state       TEXT NOT NULL CHECK (state IN ('snoozed','reached_out','dismissed','resolved')),
  until_date  TEXT,                                   -- YYYY-MM-DD (Georgia); snooze end, or an informational reach-out date
  request_id  TEXT,                                   -- idempotency: the owner request that wrote this row
  updated_at  TEXT NOT NULL
);
CREATE INDEX idx_opportunity_state_inquiry ON opportunity_state (inquiry_id);

-- "Do not suggest promotional contact": removes the customer from opportunities only. Records, schedule and history are untouched.
CREATE TABLE opportunity_restriction (
  inquiry_id TEXT PRIMARY KEY,
  created_at TEXT NOT NULL
);

UPDATE schema_meta SET version = 8 WHERE id = 1;
