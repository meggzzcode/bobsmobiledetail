-- Rolls back 0003_customer_history.sql. DESTROYS completion details and the audit trail; inquiries remain.
DROP TABLE IF EXISTS audit_log;
DROP INDEX IF EXISTS idx_inquiries_phone_norm;
DROP INDEX IF EXISTS idx_inquiries_email_norm;
DROP INDEX IF EXISTS idx_inquiries_org_norm;
ALTER TABLE inquiries DROP COLUMN phone_norm;
ALTER TABLE inquiries DROP COLUMN email_norm;
ALTER TABLE inquiries DROP COLUMN org_norm;
ALTER TABLE inquiries DROP COLUMN completed_service;
ALTER TABLE inquiries DROP COLUMN completed_amount_cents;
ALTER TABLE inquiries DROP COLUMN completed_on;
ALTER TABLE inquiries DROP COLUMN completion_notes;
