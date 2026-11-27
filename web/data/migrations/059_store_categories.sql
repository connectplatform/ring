-- 059: Admin-editable store product categories.
-- Until now categories were a baked list (ring-config store.storeCategories) with
-- labels in locale files. This table lets platform admins create, rename, reorder,
-- and retire categories at runtime from /admin/store/products.
-- Row shape (JSONB, same as other doc tables):
--   data.slug       stable id stored on store_products.data.category
--   data.labels     { "uk": "...", "en": "...", ... } per-locale display names
--   data.sortOrder  integer, ascending
--   data.active     boolean, false hides it from pickers and storefront filters
-- Empty table = the app falls back to ring-config storeCategories, so applying
-- this migration changes nothing visible until an admin edits categories.
-- Idempotent.

CREATE TABLE IF NOT EXISTS public.store_categories (
    id character varying(255) PRIMARY KEY,
    data jsonb NOT NULL DEFAULT '{}'::jsonb,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);

COMMENT ON TABLE public.store_categories IS
  'Admin-editable store product categories. id = slug used in store_products.data.category. Empty table falls back to ring-config store.storeCategories.';

CREATE INDEX IF NOT EXISTS idx_store_categories_active
  ON public.store_categories ((data->>'active'));

-- Category quick filter and the delete guard count products per slug.
CREATE INDEX IF NOT EXISTS idx_store_products_category
  ON public.store_products ((data->>'category'));

INSERT INTO schema_versions (version, description, applied_by)
SELECT '059',
       'store_categories: admin-editable product categories (fallback ring-config storeCategories)',
       current_user
WHERE NOT EXISTS (
  SELECT 1 FROM schema_versions WHERE version = '059'
);
