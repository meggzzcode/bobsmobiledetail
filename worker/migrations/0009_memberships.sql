-- Memberships: which customer is on which plan, and their private plan-page link.
-- ADDITIVE and backward compatible: one new table, nothing existing is changed.
-- Apply (only with the owner's go-ahead): wrangler d1 migrations apply <database> --remote
-- Rollback: worker/migrations/rollback/0009_down.sql
--
-- Visits used and the next visit are NOT stored: they are counted from `appointments`, so the monthly
-- allowance resets by itself and there is no counter to keep in step.
CREATE TABLE memberships (
  inquiry_id  TEXT PRIMARY KEY,           -- the customer record the plan was added on
  plan_id     TEXT NOT NULL,              -- see src/shared/plans.ts
  token       TEXT NOT NULL UNIQUE,       -- the private link; random, shows only first name, plan and next visit
  paused      INTEGER NOT NULL DEFAULT 0,
  created_at  TEXT NOT NULL
);

UPDATE schema_meta SET version = 9 WHERE id = 1;
