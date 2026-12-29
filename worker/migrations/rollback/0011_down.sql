-- Rollback of 0011: drops only what it added (intake answers, history and photos; export them first).
DROP TABLE IF EXISTS intake_state;
DROP TABLE IF EXISTS intake_photos;
DROP TABLE IF EXISTS intake_history;
DROP TABLE IF EXISTS intake_fields;
UPDATE schema_meta SET version = 10 WHERE id = 1;
