-- 058: Member-owned email CRM (AI CRM, phase 1).
-- Members connect their own mailboxes; every CRM row carries data.ownerUserId
-- (absent/null = platform-owned). Adds member channels, hashed member MCP keys,
-- and the AI usage ledger billed against the member credit balance.
-- JSONB row tables, same shape as 009_email_crm_jsonb.sql. Idempotent.

-- Member mailboxes. IMAP/SMTP passwords live encrypted in data.secretsEnc
-- (AES-256-GCM via lib/crypto.ts, key EMAIL_CRM_SECRET_KEY). Never plaintext.
CREATE TABLE IF NOT EXISTS email_crm_channels (
    id VARCHAR(255) PRIMARY KEY,
    data JSONB NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_email_crm_channels_owner ON email_crm_channels ((data->>'ownerUserId'));
CREATE INDEX IF NOT EXISTS idx_email_crm_channels_enabled ON email_crm_channels ((data->>'enabled'));
COMMENT ON TABLE email_crm_channels IS 'Member-owned AI CRM mailboxes (encrypted credentials, AI consultant settings)';

-- Member ring-mcp keys: only the sha256 hash is stored; token shown once.
CREATE TABLE IF NOT EXISTS mcp_access_keys (
    id VARCHAR(255) PRIMARY KEY,
    data JSONB NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_mcp_access_keys_hash ON mcp_access_keys ((data->>'keyHash'));
CREATE INDEX IF NOT EXISTS idx_mcp_access_keys_owner ON mcp_access_keys ((data->>'ownerUserId'));
COMMENT ON TABLE mcp_access_keys IS 'Hashed member MCP keys scoped to one owner (email routes only)';

-- AI usage ledger. id = email-crm:<channel>:<messageId>:<operation> (idempotent billing).
CREATE TABLE IF NOT EXISTS email_crm_usage (
    id VARCHAR(512) PRIMARY KEY,
    data JSONB NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_email_crm_usage_owner_created ON email_crm_usage ((data->>'ownerUserId'), (data->>'createdAt'));
COMMENT ON TABLE email_crm_usage IS 'Member AI CRM usage: cost x markup charged to credit balance';

-- Owner scoping on existing CRM tables (DB-side filters, no fetch-then-filter).
CREATE INDEX IF NOT EXISTS idx_email_threads_owner ON email_threads ((data->>'ownerUserId'));
CREATE INDEX IF NOT EXISTS idx_email_threads_lead_sort ON email_threads ((data->>'leadScoreSort'));
CREATE INDEX IF NOT EXISTS idx_email_messages_owner ON email_messages ((data->>'ownerUserId'));
CREATE INDEX IF NOT EXISTS idx_email_drafts_owner ON email_drafts ((data->>'ownerUserId'));
CREATE INDEX IF NOT EXISTS idx_email_drafts_channel ON email_drafts ((data->>'channelId'));
CREATE INDEX IF NOT EXISTS idx_email_tasks_owner ON email_tasks ((data->>'ownerUserId'));
CREATE INDEX IF NOT EXISTS idx_email_tasks_channel ON email_tasks ((data->>'channelId'));
CREATE INDEX IF NOT EXISTS idx_email_contacts_owner ON email_contacts ((data->>'ownerUserId'));

INSERT INTO schema_versions (version, description, applied_by)
SELECT '058',
       'member-owned email CRM: email_crm_channels, mcp_access_keys, email_crm_usage, owner indexes',
       current_user
WHERE NOT EXISTS (
  SELECT 1 FROM schema_versions WHERE version = '058'
);
