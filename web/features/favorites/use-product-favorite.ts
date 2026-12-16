'use client'

import { useCallback, useEffect, useState } from 'react'

const STORAGE_KEY = 'ring_favorites'

async function toggleProductFavorite(productId: string): Promise<boolean> {
  const response = await fetch('/api/users/favorites', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ favoriteType: 'product', favoriteId: productId }),
  })
  if (!response.ok) throw new Error('Favorite toggle failed')
  const data = (await response.json()) as { favorited?: boolean }
  return Boolean(data.favorited)
}

/** Move leftover browser product hearts onto user_favorites once. */
export function useMigrateLocalProductFavorites() {
  useEffect(() => {
    let raw: string | null = null
    try {
      raw = window.localStorage.getItem(STORAGE_KEY)
    } catch {
      return
    }
    if (!raw) return
    let ids: string[] = []
    try {
      const parsed = JSON.parse(raw) as unknown
      ids = Array.isArray(parsed) ? parsed.map((id) => String(id || '').trim()).filter(Boolean) : []
    } catch {
      return
    }
    if (ids.length === 0) {
      window.localStorage.removeItem(STORAGE_KEY)
      return
    }
    let cancel = false
    void (async () => {
      for (const id of ids.slice(0, 40)) {
        if (cancel) return
        const status = await fetch(
          `/api/users/favorites?favoriteType=product&favoriteId=${encodeURIComponent(id)}`,
        )
        if (!status.ok) return
        const data = (await status.json()) as { favorited?: boolean }
        if (!data.favorited) {
          const saved = await toggleProductFavorite(id)
          if (!saved) return
        }
      }
      if (!cancel) window.localStorage.removeItem(STORAGE_KEY)
    })()
    return () => {
      cancel = true
    }
  }, [])
}

export function useSavedProductIds() {
  useMigrateLocalProductFavorites()
  const [ids, setIds] = useState<string[]>([])

  const reload = useCallback(async () => {
    const response = await fetch('/api/users/favorites?favoriteType=product')
    if (!response.ok) return
    const data = (await response.json()) as { favorites?: Array<{ favoriteId?: string; favorite_id?: string }> }
    setIds(
      (data.favorites ?? [])
        .map((row) => String(row.favoriteId || row.favorite_id || '').trim())
        .filter(Boolean),
    )
  }, [])

  useEffect(() => {
    void reload()
  }, [reload])

  const remove = useCallback(async (productId: string) => {
    await toggleProductFavorite(productId)
    setIds((prev) => prev.filter((id) => id !== productId))
  }, [])

  return { ids, remove }
}

export function useProductFavorite(productId: string) {
  const [favorited, setFavorited] = useState(false)
  useMigrateLocalProductFavorites()

  useEffect(() => {
    if (!productId) return
    let cancel = false
    void fetch(`/api/users/favorites?favoriteType=product&favoriteId=${encodeURIComponent(productId)}`)
      .then((response) => (response.ok ? response.json() : null))
      .then((data: { favorited?: boolean } | null) => {
        if (!cancel && data) setFavorited(Boolean(data.favorited))
      })
      .catch(() => {})
    return () => {
      cancel = true
    }
  }, [productId])

  const toggle = useCallback(async () => {
    const next = await toggleProductFavorite(productId)
    setFavorited(next)
    return next
  }, [productId])

  return { favorited, toggle }
}
