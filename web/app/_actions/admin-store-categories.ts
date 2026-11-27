'use server'

/**
 * Store category editor actions (/admin/store/products). Platform admins only.
 * Data lives in store_categories (migration 059). Every action returns the
 * fresh admin list so the editor can re-render without a page reload.
 */
import { revalidatePath, updateTag } from 'next/cache'
import { z } from 'zod'
import { auth } from '@/auth'
import { isPlatformAdmin } from '@/features/auth/user-role'
import {
  createStoreCategory,
  deleteStoreCategory,
  listAdminStoreCategories,
  reorderStoreCategories,
  updateStoreCategory,
} from '@/features/store/services/store-categories-service'
import { STORE_CATEGORY_SLUG_RE, type AdminStoreCategory } from '@/features/store/lib/store-categories'

type CategoryActionResult =
  | { ok: true; categories: AdminStoreCategory[]; moved?: number }
  | { ok: false; error: string; blocked?: { productCount: number } }

const labelsSchema = z.record(z.string().min(2).max(8), z.string().max(120))
const slugSchema = z.string().trim().regex(STORE_CATEGORY_SLUG_RE, 'Invalid slug')

async function assertAdmin() {
  const session = await auth()
  if (!session?.user || !isPlatformAdmin(session.user.role)) {
    throw new Error('Unauthorized')
  }
}

function refresh() {
  updateTag('store:products')
  revalidatePath('/admin/store/products')
  revalidatePath('/store')
}

async function done(extra?: { moved?: number }): Promise<CategoryActionResult> {
  refresh()
  const { categories } = await listAdminStoreCategories()
  return { ok: true, categories, ...(extra ?? {}) }
}

function fail(error: unknown): CategoryActionResult {
  if (error instanceof z.ZodError) {
    return { ok: false, error: error.issues.map((issue) => issue.message).join('; ') }
  }
  return { ok: false, error: error instanceof Error ? error.message : 'Failed' }
}

export async function createStoreCategoryAction(input: {
  slug: string
  labels: Record<string, string>
}): Promise<CategoryActionResult> {
  try {
    await assertAdmin()
    const slug = slugSchema.parse(input.slug.toLowerCase())
    const labels = labelsSchema.parse(input.labels ?? {})
    await createStoreCategory({ slug, labels })
    return done()
  } catch (error) {
    return fail(error)
  }
}

export async function updateStoreCategoryAction(input: {
  slug: string
  labels?: Record<string, string>
  active?: boolean
}): Promise<CategoryActionResult> {
  try {
    await assertAdmin()
    const slug = slugSchema.parse(input.slug)
    const labels = input.labels ? labelsSchema.parse(input.labels) : undefined
    await updateStoreCategory({
      slug,
      labels,
      active: typeof input.active === 'boolean' ? input.active : undefined,
    })
    return done()
  } catch (error) {
    return fail(error)
  }
}

export async function reorderStoreCategoriesAction(orderedSlugs: string[]): Promise<CategoryActionResult> {
  try {
    await assertAdmin()
    const slugs = z.array(slugSchema).max(500).parse(orderedSlugs)
    await reorderStoreCategories(slugs)
    return done()
  } catch (error) {
    return fail(error)
  }
}

export async function deleteStoreCategoryAction(input: {
  slug: string
  reassignTo?: string
}): Promise<CategoryActionResult> {
  try {
    await assertAdmin()
    const slug = slugSchema.parse(input.slug)
    const reassignTo = input.reassignTo ? slugSchema.parse(input.reassignTo) : undefined
    const result = await deleteStoreCategory({ slug, reassignTo })
    if (result.blocked) {
      return { ok: false, error: 'Category is in use', blocked: { productCount: result.productCount } }
    }
    return done({ moved: result.moved })
  } catch (error) {
    return fail(error)
  }
}
