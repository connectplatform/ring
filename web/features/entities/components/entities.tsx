'use client'

import React, { useCallback, useMemo, useRef } from 'react'
import { motion } from 'framer-motion'
import { useLocale, useTranslations } from 'next-intl'
import { useSearchParams } from 'next/navigation'
import { useSession } from 'next-auth/react'
import { SerializedEntity } from '@/features/entities/types'
import { Link } from '@/i18n/routing'
import { Building2, Plus, Loader2 } from 'lucide-react'
import { Button } from "@/components/ui/button"
import { davinciCtaPrimary } from '@/lib/ui/davinci/glass-surface'
import { cn } from '@/lib/utils'
import { Alert, AlertDescription } from "@/components/ui/alert"
import type { Locale } from '@/i18n/shared'
import { EntityDirectoryCard } from '@/features/entities/components/entity-directory-card'
import UnifiedLoginInline from '@/features/auth/components/unified-login-inline'
import { useCursorFeed } from '@/hooks/use-cursor-feed'
import { fingerprintFromSearchParams } from '@/lib/pagination/filter-fingerprint'
import { normalizePaginatedResponse } from '@/lib/pagination/normalize-paginated-response'
import { useRealtimeEntities, useEntityUpdates, applyEntityListUpdate } from '@/hooks/use-realtime-entities'



interface EntitiesContentProps {
  initialEntities: SerializedEntity[];
  initialError: string | null;
  page: number;
  totalPages: number;
  totalEntities: number;
  lastVisible: string | null;
  limit: number;
  sort: string;
  filter: string;
}

export const EntitiesContent: React.FC<EntitiesContentProps> = ({ 
  initialEntities, 
  initialError, 
  lastVisible: initialLastVisible,
  limit,
}) => {
  const tEntities = useTranslations('modules.entities')
  const tCommon = useTranslations('common')
  const { data: session, status } = useSession({ required: false })
  const locale = useLocale() as Locale
  const searchParams = useSearchParams()

  const filterFingerprint = useMemo(
    () => fingerprintFromSearchParams('entities', searchParams),
    [searchParams],
  )

  const fetchEntitiesPage = useCallback(
    async (cursor: string | null) => {
      const queryParams = new URLSearchParams(searchParams.toString())
      queryParams.set('limit', limit.toString())
      if (cursor) queryParams.set('startAfter', cursor)
      else queryParams.delete('startAfter')

      const { apiClient } = await import('@/lib/api-client')
      const response = await apiClient.get(`/api/entities?${queryParams.toString()}`, {
        timeout: 8000,
        retries: 1,
      })

      if (!response.success) {
        throw new Error(response.error || 'Failed to fetch entities')
      }

      return normalizePaginatedResponse<SerializedEntity>(response.data, limit)
    },
    [limit, searchParams],
  )

  const {
    items: entities,
    setItems,
    loading,
    hasMore,
    error: feedError,
    sentinelRef,
    reload,
  } = useCursorFeed<SerializedEntity>({
    moduleId: 'entities',
    locale,
    limit,
    filterFingerprint,
    initialItems: initialEntities,
    initialCursor: initialLastVisible,
    enabled: true,
    fetchPage: fetchEntitiesPage,
  })

  // Tunnel discovery: entity:* events from syncEntityDiscovery
  useRealtimeEntities({ autoConnect: Boolean(session), debug: false })

  // Stable handlers via refs — reload identity churns after each fetch (same as CreditHistoryProvider)
  const reloadRef = useRef(reload)
  reloadRef.current = reload
  const setItemsRef = useRef(setItems)
  setItemsRef.current = setItems

  useEntityUpdates((update) => {
    if (update.type === 'deleted' || update.data) {
      setItemsRef.current((prev) => {
        const next = applyEntityListUpdate(prev, update)
        return next.kind === 'next' ? next.entities : prev
      })
      return
    }
    // created / updated without snippet — soft reload first page
    void reloadRef.current()
  })

  const error = feedError ?? initialError

  // Intro gating for unauthenticated users
  if (status === 'loading') {
    return (
      <div className="py-12 text-center text-xl">
        <motion.p initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.5 }}>
          {tCommon('status.loading')}
        </motion.p>
      </div>
    )
  }

  // Check if user can create entities (MEMBER and above)


  if (loading) {
    return (
      <div className="py-12 text-center text-xl">
        <motion.p
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ duration: 0.5 }}
        >
          {tEntities('loadingMessage')}
        </motion.p>
      </div>
    )
  }

  if (error) {
    return (
      <div className="py-12">
        <Alert variant="destructive">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      </div>
    )
  }

  return (
    <div className="w-full min-w-0 text-foreground">
      {entities.length === 0 && !loading && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            className="text-center py-12"
          >
            <Building2 className="h-12 w-12 mx-auto text-muted-foreground mb-4" />
            <h3 className="text-lg font-medium mb-2">{tEntities('noEntities')}</h3>
            <p className="text-muted-foreground mb-4">{tEntities('noEntitiesDescription')}</p>
            <Link href="/entities/add">
              <Button className={cn(davinciCtaPrimary)}>
                <Plus className="h-4 w-4 mr-2" />
                {tEntities('createFirstEntity')}
              </Button>
            </Link>
          </motion.div>
        )}

        <div className="flex flex-col gap-6">
          {entities.map((entity) => (
            <EntityDirectoryCard key={entity.id} entity={entity} />
          ))}
        </div>

        {loading && entities.length > 0 && (
          <div className="flex justify-center py-8">
            <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
          </div>
        )}

        {hasMore && <div ref={sentinelRef} className="h-10" />}
    </div>
  )
}

export default EntitiesContent

