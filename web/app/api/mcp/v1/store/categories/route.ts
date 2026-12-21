import { withMcpGuard } from '@/app/api/mcp/v1/_lib/guard'
import { mcpOk } from '@/app/api/mcp/v1/_lib/respond'
import { STORE_VENDOR_SCOPE } from '@/features/store/lib/vendor-mcp'
import { listActiveStoreCategories } from '@/features/store/services/store-categories-service'

/** Active store categories. Scoped vendor keys may read them; they are not vendor-private. */
export const GET = withMcpGuard(async () => {
  const categories = await listActiveStoreCategories()
  return mcpOk({
    categories: categories.map((category) => ({
      slug: category.slug,
      label: category.labels.en || category.labels.uk || category.slug,
    })),
  })
}, { allowScoped: [STORE_VENDOR_SCOPE] })
