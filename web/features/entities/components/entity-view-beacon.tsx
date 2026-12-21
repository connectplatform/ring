'use client'

import { useEffect } from 'react'

const VIEW_TTL_MS = 30 * 60 * 1000
const posted = new Set<string>()

function storageKey(entityId: string): string {
  return `ring:entity-view:${entityId}`
}

function recentlyPosted(entityId: string): boolean {
  if (typeof window === 'undefined') return false
  try {
    const raw = window.sessionStorage.getItem(storageKey(entityId))
    if (!raw) return false
    const at = Number(raw)
    return Number.isFinite(at) && Date.now() - at < VIEW_TTL_MS
  } catch {
    return false
  }
}

/** Records one entity view after the page mounts. Prefetch does not run this effect. */
export function EntityViewBeacon({ entityId, locale }: { entityId: string; locale: string }) {
  useEffect(() => {
    const id = entityId.trim()
    if (!id || posted.has(id) || recentlyPosted(id)) return
    posted.add(id)
    void fetch(`/api/entities/${encodeURIComponent(id)}/view`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ locale }),
    })
      .then((response) => {
        if (!response.ok) {
          posted.delete(id)
          return
        }
        try {
          window.sessionStorage.setItem(storageKey(id), String(Date.now()))
        } catch {
          /* private mode */
        }
      })
      .catch(() => {
        posted.delete(id)
      })
  }, [entityId, locale])

  return null
}
