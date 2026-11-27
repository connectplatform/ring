-- 059 down: drop admin-editable store categories and the registry row.
-- Products keep their data.category slug; the app falls back to ring-config storeCategories.

DROP INDEX IF EXISTS public.idx_store_products_category;
DROP INDEX IF EXISTS public.idx_store_categories_active;
DROP TABLE IF EXISTS public.store_categories;
DELETE FROM schema_versions WHERE version = '059';
