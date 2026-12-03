-- Rolls back 0004_outbound_leads.sql. DESTROYS origin, lead source, follow-up dates, partnership
-- stages/notes/service days, link codes and attribution links; the inquiry rows themselves remain
-- (manually added records stay as ordinary rows). Audit rows for the new actions are removed.
DROP INDEX IF EXISTS idx_inquiries_partner_link_code;
DROP INDEX IF EXISTS idx_inquiries_partner_id;
DROP INDEX IF EXISTS idx_inquiries_follow_up;
DROP INDEX IF EXISTS idx_inquiries_origin;
ALTER TABLE inquiries DROP COLUMN origin;
ALTER TABLE inquiries DROP COLUMN lead_source;
ALTER TABLE inquiries DROP COLUMN lead_source_note;
ALTER TABLE inquiries DROP COLUMN follow_up_date;
ALTER TABLE inquiries DROP COLUMN partner_stage;
ALTER TABLE inquiries DROP COLUMN partner_arrangement;
ALTER TABLE inquiries DROP COLUMN partner_log;
ALTER TABLE inquiries DROP COLUMN partner_service_days;
ALTER TABLE inquiries DROP COLUMN partner_link_code;
ALTER TABLE inquiries DROP COLUMN partner_id;

CREATE TABLE audit_log_old (
  id     INTEGER PRIMARY KEY AUTOINCREMENT,
  at     TEXT NOT NULL,
  action TEXT NOT NULL CHECK (action IN ('delete_inquiry','export_csv')),
  ref    TEXT NOT NULL DEFAULT '',
  detail TEXT NOT NULL DEFAULT ''
);
INSERT INTO audit_log_old (id, at, action, ref, detail)
  SELECT id, at, action, ref, detail FROM audit_log WHERE action IN ('delete_inquiry','export_csv');
DROP TABLE audit_log;
ALTER TABLE audit_log_old RENAME TO audit_log;
CREATE INDEX idx_audit_at ON audit_log (at);
