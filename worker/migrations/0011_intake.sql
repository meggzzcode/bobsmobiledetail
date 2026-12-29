-- The owner's pre-launch intake page (/bob-intake, STAGING only): answers and photos, with full history.
-- ADDITIVE and backward compatible: four new tables, nothing existing is changed. Nothing is published from them.
-- Apply (only with the owner's go-ahead): wrangler d1 migrations apply <database> --remote
-- Rollback: worker/migrations/rollback/0011_down.sql
CREATE TABLE intake_fields (
  field       TEXT PRIMARY KEY,
  label       TEXT NOT NULL,
  value       TEXT NOT NULL,
  updated_at  INTEGER NOT NULL            -- unix seconds
);

-- Append only: every change, so nothing is overwritten silently.
CREATE TABLE intake_history (
  seq     INTEGER PRIMARY KEY AUTOINCREMENT,
  at      INTEGER NOT NULL,
  round   INTEGER NOT NULL,
  kind    TEXT NOT NULL CHECK (kind IN ('set', 'photo_added', 'photo_removed', 'done')),
  field   TEXT NOT NULL,                  -- field name, or the photo id
  old     TEXT NOT NULL DEFAULT '',
  new     TEXT NOT NULL DEFAULT ''
);

CREATE TABLE intake_photos (
  id          TEXT PRIMARY KEY,
  data        TEXT NOT NULL,              -- base64 JPEG without metadata
  round       INTEGER NOT NULL,
  created_at  INTEGER NOT NULL,
  removed_at  INTEGER                     -- removed photos are kept, only hidden from him
);

CREATE TABLE intake_state (
  key    TEXT PRIMARY KEY,                -- done_at, done_round, reviewed_seq
  value  INTEGER NOT NULL
);

UPDATE schema_meta SET version = 11 WHERE id = 1;
