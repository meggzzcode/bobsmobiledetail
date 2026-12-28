-- Rollback of 0009: drops only what it added (plan memberships and their links).
DROP TABLE IF EXISTS memberships;
UPDATE schema_meta SET version = 8 WHERE id = 1;
