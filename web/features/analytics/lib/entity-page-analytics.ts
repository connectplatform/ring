import 'server-only'

import { auth } from '@/auth'
import { resolveSessionUserRole } from '@/features/auth/user-role'
import {
  insertAnalyticsEventBatch,
  isAnalyticsStorageDisabled,
} from '@/features/analytics/lib/analytics-db'
import { getRequestForensicsContext } from '@/features/analytics/lib/request-forensics'
import { db } from '@/lib/database'

const ANALYTICS_EVENTS = 'analytics_events'

export const ENTITY_PAGE_EVENT_TYPES = {
  pageView: 'entity_page_view',
  inquiry: 'entity_contact_inquiry',
} as const

async function recordEntityEvent(input: {
  entityId: string
  ownerId?: string
  locale: string
  path: string
  eventType: string
  skipOwner?: boolean
}): Promise<void> {
  if (isAnalyticsStorageDisabled()) return
  const entityId = input.entityId.trim()
  if (!entityId || entityId === 'contact_page') return

  const session = await auth().catch(() => null)
  const visitorUserId = session?.user?.id ?? null
  if (input.skipOwner && visitorUserId && input.ownerId && visitorUserId === input.ownerId) return

  const forensics = await getRequestForensicsContext().catch(() => null)
  const sessionId = visitorUserId
    ? `server-entity:user:${visitorUserId}`
    : `server-entity:${forensics?.ip ?? 'unknown'}`

  await insertAnalyticsEventBatch(sessionId, visitorUserId, [
    {
      type: input.eventType,
      data: {
        entityId,
        locale: input.locale,
        path: input.path,
        visitorUserId,
        visitorRole: resolveSessionUserRole(session?.user?.role),
        source: 'server',
      },
      timestamp: Date.now(),
    },
  ])
}

/** Public entity detail open. The owner's own visit is not stored. */
export async function recordEntityPageView(input: {
  entityId: string
  ownerId: string
  locale: string
  path: string
}): Promise<void> {
  await recordEntityEvent({ ...input, eventType: ENTITY_PAGE_EVENT_TYPES.pageView, skipOwner: true })
}

/** Contact form submitted for a real entity. The owner's own submission is not stored. */
export async function recordEntityInquiry(input: { entityId: string; locale?: string }): Promise<void> {
  const entityId = input.entityId.trim()
  if (!entityId || entityId === 'contact_page') return
  let ownerId: string | undefined
  try {
    const row = await db().findDocById<{ addedBy?: string }>('entities', entityId)
    ownerId = row.success ? row.data?.addedBy : undefined
  } catch (error) {
    console.warn('entity owner lookup for inquiry stats failed', error)
  }
  await recordEntityEvent({
    entityId,
    ownerId,
    locale: input.locale || '',
    path: '/contact',
    eventType: ENTITY_PAGE_EVENT_TYPES.inquiry,
    skipOwner: true,
  })
}

async function queryEntityEvents(since: Date, eventType: string, entityId: string) {
  if (isAnalyticsStorageDisabled()) return [] as Array<Record<string, unknown>>
  const result = await db().queryDocs({
    collection: ANALYTICS_EVENTS,
    filters: [
      { field: 'eventType', operator: '==', value: eventType },
      { field: 'created_at', operator: '>=', value: since },
    ],
    orderBy: [{ field: 'created_at', direction: 'desc' }],
    pagination: { limit: 5000 },
  })
  if (!result.success || !result.data?.length) return []
  return (result.data as Array<Record<string, unknown>>).filter((row) => {
    const payload = (row.payload ?? {}) as Record<string, unknown>
    return payload.entityId === entityId
  })
}

export async function getEntityVisitStats(entityId: string): Promise<{
  visits30d: number
  visits7d: number
  inquiries30d: number
}> {
  const empty = { visits30d: 0, visits7d: 0, inquiries30d: 0 }
  if (!entityId.trim()) return empty
  try {
    const now = Date.now()
    const weekAgo = new Date(now - 7 * 24 * 60 * 60 * 1000)
    const monthAgo = new Date(now - 30 * 24 * 60 * 60 * 1000)
    const [visits, inquiries] = await Promise.all([
      queryEntityEvents(monthAgo, ENTITY_PAGE_EVENT_TYPES.pageView, entityId),
      queryEntityEvents(monthAgo, ENTITY_PAGE_EVENT_TYPES.inquiry, entityId),
    ])
    const visits7d = visits.filter((row) => {
      const raw = (row.created_at as string | Date | undefined) ?? row.recordedAt
      const when = raw ? new Date(raw as string) : null
      return Boolean(when && !Number.isNaN(when.getTime()) && when >= weekAgo)
    }).length
    return { visits30d: visits.length, visits7d, inquiries30d: inquiries.length }
  } catch (error) {
    console.warn('getEntityVisitStats failed', error)
    return empty
  }
}
