-- Rolls back 0008_opportunities.sql. DESTROYS the owner's opportunity decisions (snoozed / reached out / dismissed /
-- resolved) and every promotional restriction; customer, schedule and quote records are untouched. Saved opportunity
-- settings in the `settings` table are harmless and kept.
-- Deploy a Worker built for schema 7 FIRST: a schema-8 Worker answers 503 schema_outdated against a rolled-back database.
DROP TABLE IF EXISTS opportunity_state;
DROP TABLE IF EXISTS opportunity_restriction;

UPDATE schema_meta SET version = 7 WHERE id = 1;
