-- Entity page analytics: count visits and inquiries by payload entity id
-- without scanning the latest 5000 events of every type.
-- Migration: 062_entity_page_analytics_index.sql

CREATE INDEX IF NOT EXISTS idx_analytics_events_entity_payload
  ON public.analytics_events (
    (data->'payload'->>'entityId'),
    (data->>'eventType'),
    created_at DESC
  )
  WHERE (data->>'eventType') IN ('entity_page_view', 'entity_contact_inquiry');

INSERT INTO schema_versions (version, description, applied_by)
SELECT '062',
       'Entity page analytics: partial index on payload entityId for entity_page_view and entity_contact_inquiry',
       current_user
WHERE NOT EXISTS (
  SELECT 1 FROM schema_versions WHERE version = '062'
);
