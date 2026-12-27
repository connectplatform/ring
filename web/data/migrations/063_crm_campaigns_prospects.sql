-- 063: CRM Campaign Tracker (Phase A): prospect pools, unified person/entity prospects, and outreach messages/draft queue.
-- JSONB row tables, same shape as 009_email_crm_jsonb.sql / 061_newsletter_subscriptions.sql. Idempotent, expand-only, no FKs.
-- Gated per clone by ring-config crmCampaigns.enabled (default false): clones without 063 degrade safely on 42P01.

CREATE TABLE IF NOT EXISTS crm_prospect_pools (
    id VARCHAR(255) PRIMARY KEY,
    data JSONB NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_crm_prospect_pools_slug
    ON crm_prospect_pools ((data->>'slug')) WHERE (data->>'slug') IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_crm_prospect_pools_campaign_tag
    ON crm_prospect_pools ((data->>'campaignTag'));
CREATE INDEX IF NOT EXISTS idx_crm_prospect_pools_status
    ON crm_prospect_pools ((data->>'status'));
CREATE INDEX IF NOT EXISTS idx_crm_prospect_pools_owner
    ON crm_prospect_pools ((data->>'ownerUserId'));
COMMENT ON TABLE crm_prospect_pools IS 'CRM campaign pools (stages, owner, campaignTag, dates); soft-delete via data.status=deleted';

CREATE TABLE IF NOT EXISTS crm_prospects (
    id VARCHAR(255) PRIMARY KEY,
    data JSONB NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_crm_prospects_kind
    ON crm_prospects ((data->>'kind'));
CREATE INDEX IF NOT EXISTS idx_crm_prospects_status
    ON crm_prospects ((data->>'status'));
CREATE INDEX IF NOT EXISTS idx_crm_prospects_email
    ON crm_prospects (LOWER(data->>'email')) WHERE (data->>'email') IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_crm_prospects_domain
    ON crm_prospects (LOWER(data->>'domain')) WHERE (data->>'domain') IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_crm_prospects_linked_entity
    ON crm_prospects ((data->>'linkedEntityId')) WHERE (data->>'linkedEntityId') IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_crm_prospects_owner
    ON crm_prospects ((data->>'ownerUserId'));
CREATE INDEX IF NOT EXISTS idx_crm_prospects_pool_ids_gin
    ON crm_prospects USING GIN ((data->'poolIds'));
COMMENT ON TABLE crm_prospects IS 'Unified person and org/entity CRM prospects; supports rows without email (form/manual/social)';

CREATE TABLE IF NOT EXISTS crm_prospect_messages (
    id VARCHAR(255) PRIMARY KEY,
    data JSONB NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_crm_prospect_messages_prospect
    ON crm_prospect_messages ((data->>'prospectId'));
CREATE INDEX IF NOT EXISTS idx_crm_prospect_messages_pool
    ON crm_prospect_messages ((data->>'poolId'));
CREATE INDEX IF NOT EXISTS idx_crm_prospect_messages_status_tag
    ON crm_prospect_messages ((data->>'status'), (data->>'campaignTag'));
CREATE INDEX IF NOT EXISTS idx_crm_prospect_messages_recipient
    ON crm_prospect_messages (LOWER(data->>'recipientEmail')) WHERE (data->>'recipientEmail') IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_crm_prospect_messages_message_id
    ON crm_prospect_messages ((data->>'messageId')) WHERE (data->>'messageId') IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_crm_prospect_messages_thread
    ON crm_prospect_messages ((data->>'threadId')) WHERE (data->>'threadId') IS NOT NULL;
COMMENT ON TABLE crm_prospect_messages IS 'Unified outreach draft queue and multi-channel message log (email, website_form, social, manual)';

INSERT INTO schema_versions (version, description, applied_by)
SELECT '063',
       'CRM campaign tracker Phase A: crm_prospect_pools, crm_prospects, crm_prospect_messages',
       current_user
WHERE NOT EXISTS (
  SELECT 1 FROM schema_versions WHERE version = '063'
);
