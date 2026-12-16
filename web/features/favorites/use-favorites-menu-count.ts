'use client'

import { useEffect, useState } from 'react'
import { useMigrateLocalProductFavorites } from './use-product-favorite'

/**
 * Sidebar badge for /favorites.
 * Product hearts and other saves live in user_favorites / likes.
 */
export function useFavoritesMenuCount(): number {
  useMigrateLocalProductFavorites()
  const [count, setCount] = useState(0)

  useEffect(() => {
    let cancel = false
    void fetch('/api/favorites/library', { credentials: 'same-origin' })
      .then((response) => (response.ok ? response.json() : null))
      .then((data: { items?: unknown[] } | null) => {
        if (cancel || !data?.items) return
        setCount(data.items.length)
      })
      .catch(() => {})
    return () => {
      cancel = true
    }
  }, [])

  return count
}
