-- Owner settings, schema-version guard and organization-name normalization fix.
-- ADDITIVE and backward compatible: no existing column is changed or dropped, every row is preserved,
-- and the previous Worker version keeps working against this schema (expand/contract: this is the "expand").
-- Apply (only with the owner's go-ahead): wrangler d1 migrations apply <database> --remote
--   or paste this file into the Cloudflare dashboard D1 console (see docs/MIGRATION-HANDOFF.md).
-- Rollback: worker/migrations/rollback/0005_down.sql

-- Owner-editable settings (currently: data-retention policy) and last-known Turnstile outcome.
-- NO customer data. An absent row means "use the Worker's environment variable", so applying this
-- migration changes no behaviour by itself.
CREATE TABLE settings (
  key        TEXT PRIMARY KEY,
  value      TEXT NOT NULL,
  updated_at TEXT
);

-- Schema version the database is at. The Worker refuses database-backed requests (503, schema_outdated)
-- when this is lower than the version it was built for, instead of failing half-way through a write.
-- Every future migration ends with:  UPDATE schema_meta SET version = <its number> WHERE id = 1;
CREATE TABLE schema_meta (
  id      INTEGER PRIMARY KEY CHECK (id = 1),
  version INTEGER NOT NULL
);
INSERT INTO schema_meta (id, version) VALUES (1, 5);

-- Organization-name normalization, corrected so SQL and the TypeScript normalizer (normalizeOrg in
-- src/shared/normalize.ts) agree exactly: ASCII lowercase; every whitespace character (tab, newline,
-- NBSP, other Unicode spaces) becomes one space; runs of spaces collapse to one; punctuation around the
-- name is stripped. Re-derives org_norm for EVERY row from details.org, so existing records stay searchable.
-- (char(1)/char(2) collapse any run of spaces to one: " " -> 1,2 ; "2,1" -> removed ; "1,2" -> " ".)
UPDATE inquiries SET org_norm =
  trim(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(lower(CASE WHEN json_valid(details) THEN COALESCE(json_extract(details, '$.org'),
    '') ELSE '' END), char(9), ' '), char(10), ' '), char(11), ' '), char(12), ' '), char(13), ' '), char(160),
    ' '), char(5760), ' '), char(8192), ' '), char(8193), ' '), char(8194), ' '), char(8195), ' '), char(8196),
    ' '), char(8197), ' '), char(8198), ' '), char(8199), ' '), char(8200), ' '), char(8201), ' '), char(8202),
    ' '), char(8232), ' '), char(8233), ' '), char(8239), ' '), char(8287), ' '), char(12288), ' '), char(65279),
    ' '), ' ', char(1) || char(2)), char(2) || char(1), ''), char(1) || char(2), ' '),
    ' .,;:!?"''()[]{}-_/\|*' || char(8220) || char(8221) || char(8216) || char(8217)
  );

-- audit_log: allow the new 'update_settings' action. SQLite cannot alter a CHECK, so the table is
-- rebuilt with every existing row copied unchanged. Still no customer data.
CREATE TABLE audit_log_new (
  id     INTEGER PRIMARY KEY AUTOINCREMENT,
  at     TEXT NOT NULL,
  action TEXT NOT NULL CHECK (action IN ('delete_inquiry','export_csv','create_inquiry','partner_link_code','update_settings')),
  ref    TEXT NOT NULL DEFAULT '',
  detail TEXT NOT NULL DEFAULT ''
);
INSERT INTO audit_log_new (id, at, action, ref, detail) SELECT id, at, action, ref, detail FROM audit_log;
DROP TABLE audit_log;
ALTER TABLE audit_log_new RENAME TO audit_log;
CREATE INDEX idx_audit_at ON audit_log (at);
