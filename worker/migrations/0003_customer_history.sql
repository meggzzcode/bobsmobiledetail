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
