-- Rolls back 0006_scheduling.sql. DESTROYS every appointment, block, community visit and the community
-- settings of every partnership (public ids, names, access notes). Inquiry rows themselves remain, including
-- any completion data already written to them. The saved community service (settings key) is removed.
-- Deploy a Worker built for schema 5 FIRST: a schema-6 Worker answers 503 schema_outdated against a rolled-back database.
DROP TABLE IF EXISTS appointments;
DROP TABLE IF EXISTS visits;
DELETE FROM settings WHERE key = 'community_service';

DROP INDEX IF EXISTS idx_inquiries_community_id;
DROP INDEX IF EXISTS idx_inquiries_completion_appt;
ALTER TABLE inquiries DROP COLUMN community_id;
ALTER TABLE inquiries DROP COLUMN community_enabled;
ALTER TABLE inquiries DROP COLUMN public_name;
ALTER TABLE inquiries DROP COLUMN public_work_area;
ALTER TABLE inquiries DROP COLUMN public_arrival;
ALTER TABLE inquiries DROP COLUMN private_access;
ALTER TABLE inquiries DROP COLUMN permission_notes;
ALTER TABLE inquiries DROP COLUMN utilities;
ALTER TABLE inquiries DROP COLUMN address;
ALTER TABLE inquiries DROP COLUMN completion_appointment_id;

CREATE TABLE audit_log_old (
  id     INTEGER PRIMARY KEY AUTOINCREMENT,
  at     TEXT NOT NULL,
  action TEXT NOT NULL CHECK (action IN ('delete_inquiry','export_csv','create_inquiry','partner_link_code','update_settings')),
  ref    TEXT NOT NULL DEFAULT '',
  detail TEXT NOT NULL DEFAULT ''
);
INSERT INTO audit_log_old (id, at, action, ref, detail)
  SELECT id, at, action, ref, detail FROM audit_log
  WHERE action IN ('delete_inquiry','export_csv','create_inquiry','partner_link_code','update_settings');
DROP TABLE audit_log;
ALTER TABLE audit_log_old RENAME TO audit_log;
CREATE INDEX idx_audit_at ON audit_log (at);

UPDATE schema_meta SET version = 5 WHERE id = 1;
