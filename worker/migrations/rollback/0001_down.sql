-- DESTRUCTIVE: removes all inquiry data. Export first: wrangler d1 export bobs-inquiries --remote --output=backup.sql
DROP TABLE IF EXISTS rate_events;
DROP TABLE IF EXISTS notification_log;
DROP TABLE IF EXISTS push_subscriptions;
DROP TABLE IF EXISTS inquiries;
