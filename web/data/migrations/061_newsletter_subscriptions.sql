-- 061: Newsletter subscriptions (email + Telegram) for the weekly /news digest and manual sendouts.
-- JSONB row tables, same shape as 009_email_crm_jsonb.sql / 058_email_crm_owner.sql. Idempotent, expand-only.
-- Gated per clone by ring-config newsletter.enabled (default false): clones without 061 never touch these tables.

CREATE TABLE IF NOT EXISTS newsletter_lists (
    id VARCHAR(255) PRIMARY KEY,
    data JSONB NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_newsletter_lists_slug ON newsletter_lists ((data->>'slug'));
COMMENT ON TABLE newsletter_lists IS 'Newsletter lists (weekly-news, monthly, custom); sender = emailCrm channel id';

-- Subscribers. Email subscriber id = sub_<sha256(email)[0..24]>, Telegram-only id = tg_<telegramId>.
CREATE TABLE IF NOT EXISTS newsletter_subscribers (
    id VARCHAR(255) PRIMARY KEY,
    data JSONB NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_newsletter_subscribers_email
    ON newsletter_subscribers ((data->>'email')) WHERE (data->>'email') IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_newsletter_subscribers_telegram ON newsletter_subscribers ((data->>'telegramId'));
CREATE INDEX IF NOT EXISTS idx_newsletter_subscribers_status ON newsletter_subscribers ((data->>'status'));
COMMENT ON TABLE newsletter_subscribers IS 'Newsletter subscribers: email and/or telegramId, listIds[], consent record, status';

CREATE TABLE IF NOT EXISTS newsletter_campaigns (
    id VARCHAR(255) PRIMARY KEY,
    data JSONB NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_newsletter_campaigns_status ON newsletter_campaigns ((data->>'status'));
CREATE INDEX IF NOT EXISTS idx_newsletter_campaigns_list ON newsletter_campaigns ((data->>'listId'));
COMMENT ON TABLE newsletter_campaigns IS 'Newsletter campaigns (weekly_news digest, monthly, custom) with rendered per-locale snapshot';

-- Delivery log. id = <campaignId>:<channel>:<subscriberId> (idempotency key: a retry never double sends).
CREATE TABLE IF NOT EXISTS newsletter_deliveries (
    id VARCHAR(512) PRIMARY KEY,
    data JSONB NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_newsletter_deliveries_campaign ON newsletter_deliveries ((data->>'campaignId'));
COMMENT ON TABLE newsletter_deliveries IS 'Per-recipient newsletter delivery log keyed by campaign:channel:subscriber';

-- Default lists (insert-if-missing).
INSERT INTO newsletter_lists (id, data)
SELECT 'weekly-news', jsonb_build_object(
    'slug', 'weekly-news', 'name', 'Weekly news digest', 'kind', 'weekly_news',
    'channels', jsonb_build_array('email', 'telegram'), 'defaultLocale', 'en',
    'isDefault', true, 'enabled', true,
    'createdAt', to_char(NOW() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'))
WHERE NOT EXISTS (SELECT 1 FROM newsletter_lists WHERE id = 'weekly-news');

INSERT INTO newsletter_lists (id, data)
SELECT 'monthly', jsonb_build_object(
    'slug', 'monthly', 'name', 'Monthly newsletter', 'kind', 'monthly',
    'channels', jsonb_build_array('email'), 'defaultLocale', 'en',
    'isDefault', false, 'enabled', true,
    'createdAt', to_char(NOW() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'))
WHERE NOT EXISTS (SELECT 1 FROM newsletter_lists WHERE id = 'monthly');

INSERT INTO schema_versions (version, description, applied_by)
SELECT '061',
       'newsletter: newsletter_lists, newsletter_subscribers, newsletter_campaigns, newsletter_deliveries + default lists',
       current_user
WHERE NOT EXISTS (
  SELECT 1 FROM schema_versions WHERE version = '061'
);
