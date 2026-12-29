-- Rollback of 0010: drops only what it added (request photos and upload sessions).
DROP TABLE IF EXISTS inquiry_photos;
DROP TABLE IF EXISTS photo_sessions;
UPDATE schema_meta SET version = 9 WHERE id = 1;
