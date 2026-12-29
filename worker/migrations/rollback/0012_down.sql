-- Rollback of 0012: drops only what it added. Receipt and friend links stop working; follow-up counts are lost.
DROP TABLE IF EXISTS text_nudges;
DROP TABLE IF EXISTS referrals;
DROP TABLE IF EXISTS referral_codes;
DROP TABLE IF EXISTS receipt_links;
UPDATE schema_meta SET version = 11 WHERE id = 1;
