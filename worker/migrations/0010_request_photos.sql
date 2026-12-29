-- Photos a customer adds to a booking request.
-- ADDITIVE and backward compatible: two new tables, nothing existing is changed.
-- Apply (only with the owner's go-ahead): wrangler d1 migrations apply <database> --remote
-- Rollback: worker/migrations/rollback/0010_down.sql
--
-- A photo first belongs to a short-lived upload session (only the hash of its token is stored) and is
-- attached to the request when the request is stored. Photos never attached are deleted after expiry.
-- Stored in D1 as base64 JPEG (at most 300 KB each, 4 per request); no R2.
CREATE TABLE photo_sessions (
  token_hash  TEXT PRIMARY KEY,
  expires_at  INTEGER NOT NULL            -- unix seconds
);

CREATE TABLE inquiry_photos (
  id            TEXT PRIMARY KEY,
  session_hash  TEXT,                     -- set until the request is stored
  inquiry_id    TEXT,                     -- set once the request is stored
  data          TEXT NOT NULL,            -- base64 JPEG without metadata
  created_at    INTEGER NOT NULL          -- unix seconds
);
CREATE INDEX idx_inquiry_photos_inquiry ON inquiry_photos (inquiry_id);
CREATE INDEX idx_inquiry_photos_session ON inquiry_photos (session_hash);

UPDATE schema_meta SET version = 10 WHERE id = 1;
