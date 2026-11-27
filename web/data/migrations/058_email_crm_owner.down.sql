-- 058 down: drop member CRM tables and owner indexes. Member rows in the
-- existing CRM tables keep their data.ownerUserId (harmless without the code).

DROP INDEX IF EXISTS idx_email_contacts_owner;
DROP INDEX IF EXISTS idx_email_tasks_channel;
DROP INDEX IF EXISTS idx_email_tasks_owner;
DROP INDEX IF EXISTS idx_email_drafts_channel;
DROP INDEX IF EXISTS idx_email_drafts_owner;
DROP INDEX IF EXISTS idx_email_messages_owner;
DROP INDEX IF EXISTS idx_email_threads_lead_sort;
DROP INDEX IF EXISTS idx_email_threads_owner;
DROP TABLE IF EXISTS email_crm_usage;
DROP TABLE IF EXISTS mcp_access_keys;
DROP TABLE IF EXISTS email_crm_channels;
DELETE FROM schema_versions WHERE version = '058';
