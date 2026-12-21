'use client'

import { createContext, useCallback, useContext, useMemo, useRef, type ReactNode } from 'react'
import type { VendorDraftPatch } from '@/features/store/lib/vendor-draft-patch'

export type VendorDraftSnapshot = {
  name?: string
  description?: string
  longDescription?: string
  price?: string
  category?: string
}

type DraftHandlers = {
  read: () => VendorDraftSnapshot
  apply: (patch: VendorDraftPatch) => void
}

type VendorProductDraftContextValue = {
  vendorEntityId: string
  vendorName?: string
  bind: (handlers: DraftHandlers) => void
  read: () => VendorDraftSnapshot
  apply: (patch: VendorDraftPatch) => void
}

const VendorProductDraftContext = createContext<VendorProductDraftContextValue | null>(null)

export function VendorProductDraftProvider({
  vendorEntityId,
  vendorName,
  children,
}: {
  vendorEntityId: string
  vendorName?: string
  children: ReactNode
}) {
  const handlers = useRef<DraftHandlers | null>(null)
  const bind = useCallback((next: DraftHandlers) => {
    handlers.current = next
  }, [])
  const read = useCallback(() => handlers.current?.read() || {}, [])
  const apply = useCallback((patch: VendorDraftPatch) => {
    handlers.current?.apply(patch)
  }, [])
  const value = useMemo<VendorProductDraftContextValue>(
    () => ({ vendorEntityId, vendorName, bind, read, apply }),
    [apply, bind, read, vendorEntityId, vendorName],
  )

  return (
    <VendorProductDraftContext.Provider value={value}>{children}</VendorProductDraftContext.Provider>
  )
}

export function useVendorProductDraft(): VendorProductDraftContextValue | null {
  return useContext(VendorProductDraftContext)
}
