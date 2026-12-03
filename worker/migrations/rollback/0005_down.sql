-- Rolls back 0005_settings_schema.sql. Drops the settings and schema_meta tables (the owner's retention
-- choice and the last-Turnstile record are lost; the Worker then follows its environment variables again)
-- and removes 'update_settings' audit rows. Inquiry rows are untouched. The corrected org_norm values are
-- LEFT IN PLACE on purpose: they are a strict improvement and old code only compares them for equality.
-- If you roll the database back, deploy a Worker version built for schema 4 FIRST (a newer Worker will
-- answer 503 schema_outdated against this database).
DROP TABLE IF EXISTS settings;
DROP TABLE IF EXISTS schema_meta;

CREATE TABLE audit_log_old (
  id     INTEGER PRIMARY KEY AUTOINCREMENT,
  at     TEXT NOT NULL,
  action TEXT NOT NULL CHECK (action IN ('delete_inquiry','export_csv','create_inquiry','partner_link_code')),
  ref    TEXT NOT NULL DEFAULT '',
  detail TEXT NOT NULL DEFAULT ''
);
INSERT INTO audit_log_old (id, at, action, ref, detail)
  SELECT id, at, action, ref, detail FROM audit_log WHERE action <> 'update_settings';
DROP TABLE audit_log;
ALTER TABLE audit_log_old RENAME TO audit_log;
CREATE INDEX idx_audit_at ON audit_log (at);
