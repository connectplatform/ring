-- 061 down (never run by ring-db-migrate.py). Drops newsletter tables and their data.
DROP TABLE IF EXISTS newsletter_deliveries;
DROP TABLE IF EXISTS newsletter_campaigns;
DROP TABLE IF EXISTS newsletter_subscribers;
DROP TABLE IF EXISTS newsletter_lists;
DELETE FROM schema_versions WHERE version = '061';
