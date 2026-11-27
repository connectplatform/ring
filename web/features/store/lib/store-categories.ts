/**
 * Store category registry, client-safe part.
 *
 * Source of truth, in order:
 *   1. `store_categories` table (059), edited at /admin/store/products
 *   2. ring-config `store.storeCategories` (baked per clone)
 *   3. Layer1 platform defaults (`STORE_VENDOR_CATEGORY_IDS`)
 * Products keep the slug in `store_products.data.category`.
 */
import { STORE_PRODUCT_CATEGORIES } from '@/lib/zod/store-product'
import { STORE_VENDOR_CATEGORY_IDS } from '@/constants/store-vendor-categories'

export type StoreCategorySource = 'db' | 'config'

export interface StoreCategory {
  slug: string
  /** Per-locale display names. Empty means the locale files name it. */
  labels: Record<string, string>
  sortOrder: number
  active: boolean
  source: StoreCategorySource
}

export interface AdminStoreCategory extends StoreCategory {
  productCount: number
}

export const STORE_CATEGORY_SLUG_RE = /^[a-z0-9][a-z0-9_-]{0,63}$/

/** Baked fallback list: ring-config categories, else Layer1 defaults. */
export function configStoreCategorySlugs(): string[] {
  return STORE_PRODUCT_CATEGORIES.length > 0
    ? [...STORE_PRODUCT_CATEGORIES]
    : [...STORE_VENDOR_CATEGORY_IDS]
}

export function configStoreCategories(): StoreCategory[] {
  return configStoreCategorySlugs().map((slug, index) => ({
    slug,
    labels: {},
    sortOrder: index,
    active: true,
    source: 'config' as const,
  }))
}

/** Turn a display name into a slug: lowercase latin, digits, dashes. Cyrillic is transliterated. */
export function slugifyStoreCategory(name: string): string {
  const map: Record<string, string> = {
    а: 'a', б: 'b', в: 'v', г: 'h', ґ: 'g', д: 'd', е: 'e', є: 'ie', ж: 'zh', з: 'z', и: 'y', і: 'i',
    ї: 'i', й: 'i', к: 'k', л: 'l', м: 'm', н: 'n', о: 'o', п: 'p', р: 'r', с: 's', т: 't', у: 'u',
    ф: 'f', х: 'kh', ц: 'ts', ч: 'ch', ш: 'sh', щ: 'shch', ь: '', ю: 'iu', я: 'ia', ы: 'y', э: 'e',
    ё: 'e', ъ: '',
  }
  const out = name
    .trim()
    .toLowerCase()
    .split('')
    .map((ch) => (ch in map ? map[ch] : ch))
    .join('')
    .replace(/['ʼ’`]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64)
  return out
}

/** Display name: stored label for the locale, then the locale-file name, then the slug. */
export function storeCategoryLabel(
  category: Pick<StoreCategory, 'slug' | 'labels'> | undefined,
  locale: string,
  fallback: (slug: string) => string,
  slug?: string,
): string {
  const key = category?.slug ?? slug ?? ''
  const stored = category?.labels?.[locale]?.trim()
  if (stored) return stored
  return fallback(key)
}
