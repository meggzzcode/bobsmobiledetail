-- Outbound lead + partnership management. ADDITIVE and backward compatible: every existing row is
-- preserved (it becomes origin 'website' with no source/stage/follow-up); no existing column changes meaning.
-- Apply (only with the owner's go-ahead): wrangler d1 migrations apply bobs-inquiries --remote
-- Rollback: worker/migrations/rollback/0004_down.sql

-- Where the record came from. Old rows are website submissions.
ALTER TABLE inquiries ADD COLUMN origin TEXT NOT NULL DEFAULT 'website' CHECK (origin IN ('website','manual'));
ALTER TABLE inquiries ADD COLUMN lead_source      TEXT NOT NULL DEFAULT '';  -- fixed list id (src/shared/outbound.ts) or ''
ALTER TABLE inquiries ADD COLUMN lead_source_note TEXT NOT NULL DEFAULT '';  -- short free text (<= 80)
ALTER TABLE inquiries ADD COLUMN follow_up_date   TEXT;                      -- YYYY-MM-DD, NULL = none

-- Partnership pipeline (partnership rows only). NULL = never set; the app then DISPLAYS a default
-- derived from status. Separate from `status`, which keeps its meaning and filters.
ALTER TABLE inquiries ADD COLUMN partner_stage TEXT
  CHECK (partner_stage IS NULL OR partner_stage IN
    ('prospect','outreach_sent','in_conversation','interested','service_day_agreed','active','not_proceeding'));
ALTER TABLE inquiries ADD COLUMN partner_arrangement  TEXT NOT NULL DEFAULT '';    -- agreed arrangements (<= 500)
ALTER TABLE inquiries ADD COLUMN partner_log          TEXT NOT NULL DEFAULT '[]';  -- JSON [{at,text}] conversation notes (<= 30)
ALTER TABLE inquiries ADD COLUMN partner_service_days TEXT NOT NULL DEFAULT '[]';  -- JSON [{date,note}] previous service days (<= 20)

-- Opaque random quote-link code (10 chars) the owner generates for ONE partnership; NULL = none/revoked.
ALTER TABLE inquiries ADD COLUMN partner_link_code TEXT;
CREATE UNIQUE INDEX idx_inquiries_partner_link_code ON inquiries (partner_link_code) WHERE partner_link_code IS NOT NULL;

-- Attribution: a customer record points at the partnership row that referred it. No foreign key on
-- purpose: deleting a partnership NULLs these links in application code; customer rows are never deleted with it.
ALTER TABLE inquiries ADD COLUMN partner_id TEXT;
CREATE INDEX idx_inquiries_partner_id ON inquiries (partner_id) WHERE partner_id IS NOT NULL;
CREATE INDEX idx_inquiries_follow_up ON inquiries (follow_up_date) WHERE follow_up_date IS NOT NULL;
CREATE INDEX idx_inquiries_origin ON inquiries (origin);

-- audit_log: allow the new owner actions. SQLite cannot alter a CHECK, so the table is rebuilt
-- with every existing row copied unchanged. Still no customer data: action, opaque reference, short note.
CREATE TABLE audit_log_new (
  id     INTEGER PRIMARY KEY AUTOINCREMENT,
  at     TEXT NOT NULL,
  action TEXT NOT NULL CHECK (action IN ('delete_inquiry','export_csv','create_inquiry','partner_link_code')),
  ref    TEXT NOT NULL DEFAULT '',
  detail TEXT NOT NULL DEFAULT ''
);
INSERT INTO audit_log_new (id, at, action, ref, detail) SELECT id, at, action, ref, detail FROM audit_log;
DROP TABLE audit_log;
ALTER TABLE audit_log_new RENAME TO audit_log;
CREATE INDEX idx_audit_at ON audit_log (at);
