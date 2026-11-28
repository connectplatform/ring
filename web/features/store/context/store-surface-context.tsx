'use client'

import { createContext, use, useMemo, type ReactNode } from 'react'
import type { Locale } from '@/i18n/shared'
import {
  buildStoreHrefs,
  WEB_STORE_SURFACE,
  type StoreSurface,
  type StoreSurfacePaths,
} from '@/features/store/lib/store-surface'

const StoreSurfaceContext = createContext<StoreSurface>(WEB_STORE_SURFACE)

/**
 * Lets L1 store clients render on another surface (for example the Telegram Mini App
 * under /tg-mini-app/store). Without a provider every client links to `/store`,
 * so the web store is unchanged.
 */
export function StoreSurfaceProvider({
  surface,
  children,
}: {
  surface: StoreSurface
  children: ReactNode
}) {
  const value = useMemo(
    () => ({ id: surface.id, basePath: surface.basePath, ordersPath: surface.ordersPath }),
    [surface.id, surface.basePath, surface.ordersPath],
  )
  return <StoreSurfaceContext.Provider value={value}>{children}</StoreSurfaceContext.Provider>
}

export function useStoreSurface(): StoreSurface {
  return use(StoreSurfaceContext)
}

/** Localized store hrefs for the current surface. */
export function useStoreHrefs(locale: Locale): StoreSurfacePaths {
  const surface = useStoreSurface()
  return useMemo(() => buildStoreHrefs(locale, surface), [locale, surface])
}
