-- Bob's Mobile Detail — inquiry storage (Cloudflare D1 / SQLite).
-- Apply:  wrangler d1 migrations apply bobs-inquiries --remote
-- Rollback: see docs/DATABASE.md (down script: worker/migrations/rollback/0001_down.sql).

CREATE TABLE inquiries (
  id            TEXT PRIMARY KEY,                      -- opaque public reference, e.g. Q-7K3M9XQA
  submission_id TEXT NOT NULL UNIQUE,                  -- client-generated UUID; makes retries idempotent
  kind          TEXT NOT NULL CHECK (kind IN ('quote','partnership')),
  status        TEXT NOT NULL DEFAULT 'new'
                CHECK (status IN ('new','contacted','quoted','agreed','completed','closed')),
  name          TEXT NOT NULL,
  phone         TEXT NOT NULL,
  email         TEXT NOT NULL,
  location      TEXT NOT NULL,
  details       TEXT NOT NULL,                         -- JSON of kind-specific fields (never user-executed)
  owner_note    TEXT NOT NULL DEFAULT '',
  created_at    TEXT NOT NULL,                         -- ISO 8601 UTC
  updated_at    TEXT NOT NULL
);
CREATE INDEX idx_inquiries_status_created ON inquiries (status, created_at DESC);
CREATE INDEX idx_inquiries_created ON inquiries (created_at DESC);

CREATE TABLE push_subscriptions (
  id               INTEGER PRIMARY KEY AUTOINCREMENT,
  endpoint         TEXT NOT NULL UNIQUE,
  p256dh           TEXT NOT NULL,
  auth             TEXT NOT NULL,
  owner_email      TEXT NOT NULL,                      -- from the verified Access identity
  created_at       TEXT NOT NULL,
  last_success_at  TEXT,
  failure_count    INTEGER NOT NULL DEFAULT 0
);

-- Delivery metadata only (no customer data). Notification failure never affects the stored inquiry.
CREATE TABLE notification_log (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  inquiry_id  TEXT NOT NULL,
  channel     TEXT NOT NULL CHECK (channel IN ('push','email')),
  outcome     TEXT NOT NULL,                           -- sent | failed | skipped
  detail      TEXT NOT NULL DEFAULT '',                -- short status code/reason, never PII
  at          TEXT NOT NULL
);
CREATE INDEX idx_notification_log_inquiry ON notification_log (inquiry_id);

-- Fallback abuse throttle (used when the Workers rate-limit binding is not configured).
-- Stores only a salted hash of the client address, purged after 1 day.
CREATE TABLE rate_events (
  bucket TEXT NOT NULL,
  at     INTEGER NOT NULL                              -- unix seconds
);
CREATE INDEX idx_rate_events ON rate_events (bucket, at);
