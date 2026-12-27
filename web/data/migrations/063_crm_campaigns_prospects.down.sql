-- 063 down: Drop CRM Campaign Tracker Phase A tables.
DROP TABLE IF EXISTS crm_prospect_messages;
DROP TABLE IF EXISTS crm_prospects;
DROP TABLE IF EXISTS crm_prospect_pools;
DELETE FROM schema_versions WHERE version = '063';
