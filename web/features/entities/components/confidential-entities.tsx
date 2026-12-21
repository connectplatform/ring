'use client'

import React, { useState, useEffect } from 'react'
import { motion } from 'framer-motion'
import { useTranslations } from 'next-intl'
import { useTheme } from 'next-themes'
import { useSession } from "next-auth/react"
import { Entity } from '@/types'
import type { SerializedEntity } from '@/features/entities/types'
import { EntityDirectoryCard } from '@/features/entities/components/entity-directory-card'
import { Alert, AlertDescription } from "@/components/ui/alert"
import UnifiedLoginInline from '@/features/auth/components/unified-login-inline'
import { useRealtimeEntities, useEntityUpdates, applyEntityListUpdate } from '@/hooks/use-realtime-entities'

/**
 * Props for the ConfidentialEntitiesContent component
 * @interface ConfidentialEntitiesContentProps
 * @property {Entity[]} initialEntities - Initial list of confidential entities
 * @property {string | null} initialError - Initial error message, if any
 * @property {number} page - Current page number
 * @property {number} totalPages - Total number of pages
 * @property {number} totalEntities - Total number of entities
 * @property {string | null} lastVisible - ID of the last visible entity for pagination
 * @property {number} limit - Number of entities to fetch per page
 * @property {string} sort - Sorting criteria for entities
 * @property {string} filter - Filter criteria for entities
 */
interface ConfidentialEntitiesContentProps {
  initialEntities: Entity[]
  initialError: string | null
  page: number
  totalPages: number
  totalEntities: number
  lastVisible: string | null
  limit: number
  sort: string
  filter: string
}

/**
 * ConfidentialEntitiesContent component
 * Displays a list of confidential entities with details
 * 
 * User steps:
 * 1. User navigates to the confidential entities page
 * 2. The component checks the user's session status
 * 3. If authenticated, it displays the list of confidential entities
 * 4. If not authenticated, it shows a login form
 * 5. User can view entity details and navigate to individual entity pages
 * 
 * @param {ConfidentialEntitiesContentProps} props - Component props
 * @returns {React.ReactElement} The rendered ConfidentialEntitiesContent component
 */
export const ConfidentialEntitiesContent: React.FC<ConfidentialEntitiesContentProps> = ({
  initialEntities,
  initialError,
  page,
  totalPages,
  totalEntities,
  lastVisible,
  limit,
  sort,
  filter
}) => {
  const t = useTranslations('modules.entities')
  const { theme } = useTheme()
  const { data: session, status } = useSession()
  const [entities, setEntities] = useState<Entity[]>(initialEntities)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(initialError)

  useRealtimeEntities({ autoConnect: status === 'authenticated', debug: false })
  useEntityUpdates((update) => {
    if (update.type === 'deleted' || update.data) {
      setEntities((prev) => {
        const next = applyEntityListUpdate(prev, update)
        return next.kind === 'next' ? next.entities : prev
      })
      return
    }
    // No snippet — soft refetch current page
    void (async () => {
      try {
        const response = await fetch(
          `/api/confidential-entities?page=${page}&limit=${limit}&sort=${sort}&filter=${filter}${lastVisible ? `&startAfter=${lastVisible}` : ''}`,
        )
        if (!response.ok) return
        const fetchedEntities = await response.json()
        setEntities(Array.isArray(fetchedEntities) ? fetchedEntities : fetchedEntities.data ?? [])
      } catch {
        /* best-effort */
      }
    })()
  })

  useEffect(() => {
    /**
     * Fetches confidential entities from the API
     */
    const fetchConfidentialEntities = async () => {
      if (initialError || initialEntities.length > 0) {
        return
      }

      setLoading(true)
      setError(null)
      try {
        const response = await fetch(`/api/confidential-entities?page=${page}&limit=${limit}&sort=${sort}&filter=${filter}${lastVisible ? `&startAfter=${lastVisible}` : ''}`)
        if (!response.ok) {
          throw new Error('Failed to fetch confidential entities')
        }
        const fetchedEntities = await response.json()
        setEntities(fetchedEntities)
      } catch (error) {
        console.error('Error fetching confidential entities:', error)
        setError(t('errorFetchingConfidentialEntities'))
      } finally {
        setLoading(false)
      }
    }

    if (status === "authenticated") {
      fetchConfidentialEntities()
    }
  }, [initialEntities, initialError, t, status, page, limit, sort, filter, lastVisible])

  if (status === "loading") {
    return (
      <div className="w-full min-w-0 px-4 py-12 text-center sm:px-5 lg:px-6">
        <motion.p
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ duration: 0.5 }}
        >
          <div className="text-xl">{t('loadingMessage')}</div>
        </motion.p>
      </div>
    )
  }

  if (status === "unauthenticated") {
    const from = typeof window !== 'undefined' ? (window.location.pathname + window.location.search) : undefined
    return (
      <div className="min-h-[70vh] flex flex-col items-center justify-center px-4 text-center">
        <motion.h1
          initial={{ opacity: 0, y: -20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.4 }}
          className="text-4xl font-bold mb-4"
        >
          {t('confidentialTitle') || 'Confidential Entities'}
        </motion.h1>
        <motion.p
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ delay: 0.1, duration: 0.4 }}
          className="max-w-2xl text-muted-foreground mb-8"
        >
          {t('confidentialDescription') || 'Access exclusive confidential entities and partnerships. Sign in to view restricted content.'}
        </motion.p>
        <div className="w-full max-w-md">
          <UnifiedLoginInline from={from} variant="hero" />
        </div>
      </div>
    )
  }

  if (loading) {
    return (
      <div className="w-full min-w-0 px-4 py-12 text-center sm:px-5 lg:px-6">
        <motion.p
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ duration: 0.5 }}
        >
          <div className="text-xl">{t('loadingConfidentialMessage')}</div>
        </motion.p>
      </div>
    )
  }

  if (error) {
    return (
      <div className="w-full min-w-0 px-4 py-12 sm:px-5 lg:px-6">
        <Alert variant="destructive">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      </div>
    )
  }

  return (
    <div className="w-full min-w-0 text-foreground">
      <div className="px-4 py-12 sm:px-5 lg:px-6">
        <motion.h1
          initial={{ opacity: 0, y: -50 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.5 }}
        >
          <div className="text-4xl font-bold text-center mb-8">{t('confidentialEntitiesTitle')}</div>
        </motion.h1>
        <div className="flex flex-col gap-6">
          {entities.map((entity) => (
            <EntityDirectoryCard
              key={entity.id}
              entity={entity as unknown as SerializedEntity}
              detailsHref={`/confidential/entities/${entity.id}`}
              membersOnlyLabel={t('confidential')}
            />
          ))}
        </div>
      </div>
    </div>
  )
}

export default ConfidentialEntitiesContent

