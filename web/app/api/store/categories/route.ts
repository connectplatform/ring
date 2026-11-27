import { NextResponse, connection } from 'next/server'
import { listActiveStoreCategories } from '@/features/store/services/store-categories-service'

/**
 * Public, active store categories in display order (slug + per-locale labels).
 * Client pickers and storefront filters start from the baked ring-config list
 * and swap to this once it loads.
 */
export async function GET() {
  await connection()
  const categories = await listActiveStoreCategories()
  return NextResponse.json(
    { categories },
    { headers: { 'Cache-Control': 'public, max-age=30, stale-while-revalidate=120' } },
  )
}
