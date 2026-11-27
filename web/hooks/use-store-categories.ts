'use client'

import { useEffect, useState } from 'react'
import { configStoreCategories, type StoreCategory } from '@/features/store/lib/store-categories'

let shared: Promise<StoreCategory[] | null> | null = null

function loadCategories(): Promise<StoreCategory[] | null> {
  if (!shared) {
    shared = fetch('/api/store/categories', { cache: 'no-store' })
      .then(async (res) => {
        if (!res.ok) return null
        const data = (await res.json()) as { categories?: StoreCategory[] }
        return Array.isArray(data.categories) ? data.categories : null
      })
      .catch(() => null)
      .finally(() => {
        // Next mount (or the admin editor after a save) asks again.
        setTimeout(() => {
          shared = null
        }, 30_000)
      })
  }
  return shared
}

/** Drop the shared request so the next mount reads fresh categories. */
export function invalidateStoreCategoriesClient(): void {
  shared = null
}

/**
 * Active store categories in admin order. Starts from the baked ring-config list
 * so the first paint matches SSR, then swaps to the live list.
 */
export function useStoreCategories(initial?: StoreCategory[]): StoreCategory[] {
  const [categories, setCategories] = useState<StoreCategory[]>(() => initial ?? configStoreCategories())
  useEffect(() => {
    if (initial) return
    let cancelled = false
    void loadCategories().then((rows) => {
      if (!cancelled && rows && rows.length > 0) setCategories(rows)
    })
    return () => {
      cancelled = true
    }
  }, [initial])
  return initial ?? categories
}
