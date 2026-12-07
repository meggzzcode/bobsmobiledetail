-- Rolls back 0007_quote_pricing.sql. DESTROYS every owner-prepared quote and every stored pricing snapshot
-- (what each customer saw). Inquiry rows themselves remain. Export first if the owner wants a record.
-- Deploy a Worker built for schema 6 FIRST: a schema-7 Worker answers 503 schema_outdated against a rolled-back database.
DROP TABLE IF EXISTS quotes;
ALTER TABLE inquiries DROP COLUMN pricing_snapshot;
ALTER TABLE inquiries DROP COLUMN pricing_version;

CREATE TABLE audit_log_old (
  id     INTEGER PRIMARY KEY AUTOINCREMENT,
  at     TEXT NOT NULL,
  action TEXT NOT NULL CHECK (action IN ('delete_inquiry','export_csv','create_inquiry','partner_link_code','update_settings','visit_create','visit_confirm','visit_close','visit_cancel','community_activate')),
  ref    TEXT NOT NULL DEFAULT '',
  detail TEXT NOT NULL DEFAULT ''
);
INSERT INTO audit_log_old (id, at, action, ref, detail)
  SELECT id, at, action, ref, detail FROM audit_log
  WHERE action IN ('delete_inquiry','export_csv','create_inquiry','partner_link_code','update_settings','visit_create','visit_confirm','visit_close','visit_cancel','community_activate');
DROP TABLE audit_log;
ALTER TABLE audit_log_old RENAME TO audit_log;
CREATE INDEX idx_audit_at ON audit_log (at);

UPDATE schema_meta SET version = 6 WHERE id = 1;
