import { z } from 'zod'
import { updateTag } from 'next/cache'
import { PostgreSQLStoreAdapter } from '@/features/store/postgresql-adapter'
import { withMcpGuard } from '@/app/api/mcp/v1/_lib/guard'
import { mcpOk, mcpError } from '@/app/api/mcp/v1/_lib/respond'
import { readJsonBody } from '@/app/api/mcp/v1/_lib/query'
import { resolveVendorEntityId } from '@/features/store/lib/product-document'
import { ownedVendorEntityIds, STORE_VENDOR_SCOPE } from '@/features/store/lib/vendor-mcp'
import type { McpActor } from '@/lib/auth/mcp-actor-context'

// Instantiate the store adapter for PostgreSQL operations
const adapter = new PostgreSQLStoreAdapter()

// ---------------------------------------------------------------------------
// Create-product schema — vendorId is required; extra fields pass through to
// the adapter via .passthrough().
// ---------------------------------------------------------------------------
const createProductSchema = z.object({
  vendorId: z.string().min(1, 'vendorId is required'),
}).passthrough()

/**
 * Handle GET requests for listing products.
 * - Protected by withMcpGuard middleware.
 * - Retrieves all products via the adapter.
 * - Responds with the products array and total count.
 */
export const GET = withMcpGuard(async (request, actor) => {
  const scoped = await scopeProductList(actor, request.nextUrl.searchParams.get('vendorId'))
  if (scoped.error) return mcpError(scoped.error, scoped.status)
  return mcpOk({ items: scoped.items, total: scoped.items.length })
}, { allowScoped: [STORE_VENDOR_SCOPE] })

/**
 * Handle POST requests for creating a product.
 * - Protected by withMcpGuard middleware.
 * - Validates the presence of 'vendorId' in the request body via Zod schema.
 * - Delegates creation to the adapter.
 * - Returns the created product with 201 status code.
 */
export const POST = withMcpGuard(async (request, actor) => {
  const body = await readJsonBody(request)
  const parsed = createProductSchema.safeParse(body)

  if (!parsed.success) {
    return mcpError(parsed.error.issues[0]?.message ?? 'vendorId is required', 400)
  }

  if (actor.scope) {
    const owned = await ownedVendorEntityIds(actor.scope.ownerUserId)
    const vendorId = String(parsed.data.vendorId || '')
    if (!owned.includes(vendorId)) {
      return mcpError('Vendor not owned by this key', 403)
    }
  }

  const product = await adapter.createProduct(parsed.data)

  // Invalidate the `getCachedProductCatalog()` SSOT (features/store/config.ts)
  // so MCP-created products are visible immediately, not after cacheLife('minutes').
  updateTag('store:products')

  return mcpOk(product, 201)
}, { allowScoped: [STORE_VENDOR_SCOPE] })

async function scopeProductList(
  actor: McpActor,
  vendorIdParam: string | null,
): Promise<{ items: unknown[]; error?: string; status: number }> {
  const products = await adapter.listProducts()
  if (!actor.scope) return { items: products, status: 200 }

  const owned = await ownedVendorEntityIds(actor.scope.ownerUserId)
  const vendorId = vendorIdParam?.trim() || ''
  if (vendorId && !owned.includes(vendorId)) {
    return { items: [], error: 'Vendor not owned by this key', status: 403 }
  }

  const items = products.filter((product) => {
    const id = resolveVendorEntityId(product as unknown as Record<string, unknown>)
    return vendorId ? id === vendorId : owned.includes(id)
  })
  return { items, status: 200 }
}
