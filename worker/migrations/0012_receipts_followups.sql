-- Visit receipt links, friend referrals and Bob's "due for a text" count.
-- ADDITIVE and backward compatible: four new tables, nothing existing is changed.
-- Apply (only with the owner's go-ahead): wrangler d1 migrations apply <database> --remote
-- Rollback: worker/migrations/rollback/0012_down.sql

-- One row per receipt link Bob has texted. Only the SHA-256 of its key is stored. The page reads the job from
-- `inquiries`, so there is no copy of the price or visit to keep in step. Switching a link off deletes its row.
CREATE TABLE receipt_links (
  token_hash  TEXT PRIMARY KEY,
  inquiry_id  TEXT NOT NULL,              -- the completed job the link shows
  created_at  TEXT NOT NULL
);
CREATE INDEX receipt_links_inquiry ON receipt_links (inquiry_id);

-- The random code behind "Send a friend". Meant to be shared: it names nobody.
CREATE TABLE referral_codes (
  code        TEXT PRIMARY KEY,
  inquiry_id  TEXT NOT NULL UNIQUE        -- the referrer's record
);

-- A friend who booked through a code. Both get the discount once: `friend_used_on` is the friend's first job,
-- `used_on` the referrer's next one (each NULL until Bob applies it).
CREATE TABLE referrals (
  friend_id    TEXT PRIMARY KEY,
  referrer_id  TEXT NOT NULL,
  created_at   TEXT NOT NULL,
  used_on      TEXT,
  friend_used_on TEXT
);

-- Each follow-up text Bob opened to a customer. Counted per person, and only those after their last job.
CREATE TABLE text_nudges (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  inquiry_id  TEXT NOT NULL,
  sent_at     TEXT NOT NULL
);

UPDATE schema_meta SET version = 12 WHERE id = 1;
