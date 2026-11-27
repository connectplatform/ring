import 'server-only'

/**
 * Store categories, server side. See features/store/lib/store-categories.ts.
 *
 * Reads never throw: a missing table (059 not applied yet) or a DB error falls
 * back to the baked ring-config list, so storefronts keep working.
 */
import { db } from '@/lib/database'
import { logger } from '@/lib/logger'
import {
  configStoreCategories,
  STORE_CATEGORY_SLUG_RE,
  type AdminStoreCategory,
  type StoreCategory,
} from '@/features/store/lib/store-categories'

const COLLECTION = 'store_categories'
const CACHE_TTL_MS = 60_000

type CategoryDoc = {
  id: string
  slug?: string
  labels?: Record<string, unknown>
  sortOrder?: unknown
  active?: unknown
}

let cached: { at: number; rows: StoreCategory[] | null } | null = null

function toCategory(doc: CategoryDoc): StoreCategory | null {
  const slug = String(doc.slug || doc.id || '').trim()
  if (!slug) return null
  const labels: Record<string, string> = {}
  if (doc.labels && typeof doc.labels === 'object') {
    for (const [locale, value] of Object.entries(doc.labels)) {
      if (typeof value === 'string' && value.trim()) labels[locale] = value.trim()
    }
  }
  const sort = Number(doc.sortOrder)
  return {
    slug,
    labels,
    sortOrder: Number.isFinite(sort) ? sort : 0,
    active: doc.active !== false && doc.active !== 'false',
    source: 'db',
  }
}

function sortCategories(rows: StoreCategory[]): StoreCategory[] {
  return [...rows].sort((a, b) => a.sortOrder - b.sortOrder || a.slug.localeCompare(b.slug))
}

/** DB rows only (all, including inactive). Null when the table is missing or unreadable. */
async function readDbCategories(): Promise<StoreCategory[] | null> {
  if (cached && Date.now() - cached.at < CACHE_TTL_MS) return cached.rows
  try {
    const result = await db().queryDocs<CategoryDoc>({ collection: COLLECTION })
    if (!result.success) {
      cached = { at: Date.now(), rows: null }
      return null
    }
    const rows = sortCategories(
      (result.data || []).map((doc) => toCategory(doc as CategoryDoc)).filter((row): row is StoreCategory => Boolean(row)),
    )
    cached = { at: Date.now(), rows }
    return rows
  } catch (error) {
    logger.warn('store-categories: read failed, using ring-config list', {
      error: error instanceof Error ? error.message : String(error),
    })
    cached = { at: Date.now(), rows: null }
    return null
  }
}

export function invalidateStoreCategoriesCache(): void {
  cached = null
}

/** Every category an admin can see: DB rows when any exist, else the baked list. */
export async function listAllStoreCategories(): Promise<StoreCategory[]> {
  const rows = await readDbCategories()
  if (rows && rows.length > 0) return rows
  return configStoreCategories()
}

/** Active categories for pickers and storefront filters. */
export async function listActiveStoreCategories(): Promise<StoreCategory[]> {
  return (await listAllStoreCategories()).filter((row) => row.active)
}

/** True when the slug may be stored on a product. Inactive slugs stay valid so old products save. */
export async function isKnownStoreCategory(slug: string): Promise<boolean> {
  if (!slug) return false
  const all = await listAllStoreCategories()
  return all.some((row) => row.slug === slug)
}

/** slug -> label for one locale, for merging into next-intl messages. */
export async function storeCategoryLabelOverlay(locale: string): Promise<Record<string, string>> {
  const rows = await readDbCategories()
  if (!rows || rows.length === 0) return {}
  const out: Record<string, string> = {}
  for (const row of rows) {
    const label = row.labels[locale]
    if (label) out[row.slug] = label
  }
  return out
}

export async function countProductsInStoreCategory(slug: string): Promise<number> {
  try {
    const result = await db().countDocs('store_products', [{ field: 'category', operator: '=', value: slug }])
    return result.success && typeof result.data === 'number' ? result.data : 0
  } catch {
    return 0
  }
}

export async function listAdminStoreCategories(): Promise<{
  categories: AdminStoreCategory[]
  /** False when 059 is not applied: the editor shows a read-only notice. */
  editable: boolean
}> {
  const rows = await readDbCategories()
  const editable = rows !== null
  const base = rows && rows.length > 0 ? rows : configStoreCategories()
  const categories = await Promise.all(
    base.map(async (row) => ({ ...row, productCount: await countProductsInStoreCategory(row.slug) })),
  )
  return { categories, editable }
}

/**
 * First write copies the baked list into the table so ordering and renames have
 * rows to act on. No-op once the table has rows.
 */
async function ensureSeeded(): Promise<StoreCategory[]> {
  invalidateStoreCategoriesCache()
  const rows = await readDbCategories()
  if (rows === null) {
    throw new Error('store_categories table is missing. Apply migration 059_store_categories.sql first.')
  }
  if (rows.length > 0) return rows
  const seed = configStoreCategories()
  for (const row of seed) {
    const res = await db().createDoc(
      COLLECTION,
      { slug: row.slug, labels: {}, sortOrder: row.sortOrder, active: true },
      { id: row.slug },
    )
    if (!res.success) throw new Error(res.error?.message || `Failed to seed category ${row.slug}`)
  }
  invalidateStoreCategoriesCache()
  return (await readDbCategories()) ?? []
}

function cleanLabels(labels: Record<string, string>): Record<string, string> {
  const out: Record<string, string> = {}
  for (const [locale, value] of Object.entries(labels)) {
    const key = locale.trim().slice(0, 8)
    const text = String(value ?? '').trim().slice(0, 120)
    if (key && text) out[key] = text
  }
  return out
}

export async function createStoreCategory(input: { slug: string; labels: Record<string, string> }) {
  const slug = input.slug.trim().toLowerCase()
  if (!STORE_CATEGORY_SLUG_RE.test(slug)) throw new Error('Invalid slug')
  const rows = await ensureSeeded()
  if (rows.some((row) => row.slug === slug)) throw new Error('Category already exists')
  const sortOrder = rows.reduce((max, row) => Math.max(max, row.sortOrder), -1) + 1
  const res = await db().createDoc(
    COLLECTION,
    { slug, labels: cleanLabels(input.labels), sortOrder, active: true },
    { id: slug },
  )
  if (!res.success) throw new Error(res.error?.message || 'Failed to create category')
  invalidateStoreCategoriesCache()
}

export async function updateStoreCategory(input: {
  slug: string
  labels?: Record<string, string>
  active?: boolean
}) {
  const rows = await ensureSeeded()
  const existing = rows.find((row) => row.slug === input.slug)
  if (!existing) throw new Error('Category not found')
  const patch: Record<string, unknown> = {}
  if (input.labels) patch.labels = cleanLabels(input.labels)
  if (typeof input.active === 'boolean') patch.active = input.active
  const res = await db().updateDoc(COLLECTION, input.slug, patch)
  if (!res.success) throw new Error(res.error?.message || 'Failed to update category')
  invalidateStoreCategoriesCache()
}

/** Persist a full order. Unknown slugs are ignored; missing ones keep their relative order at the end. */
export async function reorderStoreCategories(orderedSlugs: string[]) {
  const rows = await ensureSeeded()
  const known = new Set(rows.map((row) => row.slug))
  const ordered = orderedSlugs.filter((slug) => known.has(slug))
  for (const row of rows) if (!ordered.includes(row.slug)) ordered.push(row.slug)
  for (let index = 0; index < ordered.length; index += 1) {
    const slug = ordered[index]
    const current = rows.find((row) => row.slug === slug)
    if (current?.sortOrder === index) continue
    const res = await db().updateDoc(COLLECTION, slug, { sortOrder: index })
    if (!res.success) throw new Error(res.error?.message || `Failed to reorder ${slug}`)
  }
  invalidateStoreCategoriesCache()
}

/**
 * Delete guard: a category that products use is only removed when the caller
 * names another category to move them to.
 */
export async function deleteStoreCategory(input: { slug: string; reassignTo?: string }) {
  const rows = await ensureSeeded()
  if (!rows.some((row) => row.slug === input.slug)) throw new Error('Category not found')
  const inUse = await countProductsInStoreCategory(input.slug)
  if (inUse > 0) {
    const target = input.reassignTo?.trim()
    if (!target) {
      return { blocked: true as const, productCount: inUse }
    }
    if (target === input.slug || !rows.some((row) => row.slug === target)) {
      throw new Error('Pick another existing category for the products')
    }
    await moveProductsToCategory(input.slug, target)
  }
  const res = await db().deleteDoc(COLLECTION, input.slug)
  if (!res.success) throw new Error(res.error?.message || 'Failed to delete category')
  invalidateStoreCategoriesCache()
  return { blocked: false as const, moved: inUse }
}

async function moveProductsToCategory(from: string, to: string) {
  const { flattenProductDocumentForWrite } = await import('@/features/store/lib/product-document')
  // Page through until nothing is left in the source category.
  for (let guard = 0; guard < 200; guard += 1) {
    const page = await db().queryDocs<Record<string, unknown>>({
      collection: 'store_products',
      filters: [{ field: 'category', operator: '=', value: from }],
      pagination: { limit: 100 },
    })
    if (!page.success) throw new Error(page.error?.message || 'Failed to read products')
    const items = page.data || []
    if (items.length === 0) return
    for (const item of items) {
      const id = String((item as { id?: string }).id || '')
      if (!id) continue
      const update = flattenProductDocumentForWrite(item as Record<string, unknown>, { category: to })
      const res = await db().updateDoc('store_products', id, update)
      if (!res.success) throw new Error(res.error?.message || `Failed to move product ${id}`)
    }
  }
  throw new Error('Too many products to move in one request')
}
