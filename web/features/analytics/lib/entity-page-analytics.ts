import 'server-only'

import { auth } from '@/auth'
import { resolveSessionUserRole } from '@/features/auth/user-role'
import {
  insertAnalyticsEventBatch,
  isAnalyticsStorageDisabled,
} from '@/features/analytics/lib/analytics-db'
import { getRequestForensicsContext } from '@/features/analytics/lib/request-forensics'
import { db } from '@/lib/database'
import { getSharedPgPool } from '@/lib/database/shared-pg-pool'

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

const DAY_MS = 24 * 60 * 60 * 1000

/** Entity id is filtered in SQL. `data->>'entityId'` would miss `data.payload.entityId`. */
export const ENTITY_VISIT_STATS_SQL = `
SELECT
  COUNT(*) FILTER (
    WHERE data->>'eventType' = 'entity_page_view' AND created_at >= $3
  )::int AS visits_7d,
  COUNT(*) FILTER (
    WHERE data->>'eventType' = 'entity_page_view'
  )::int AS visits_30d,
  COUNT(*) FILTER (
    WHERE data->>'eventType' = 'entity_contact_inquiry'
  )::int AS inquiries_30d
FROM analytics_events
WHERE (data->>'eventType') IN ('entity_page_view', 'entity_contact_inquiry')
  AND (data->'payload'->>'entityId') = $1
  AND created_at >= $2
`

export async function getEntityVisitStats(entityId: string): Promise<{
  visits30d: number
  visits7d: number
  inquiries30d: number
}> {
  const empty = { visits30d: 0, visits7d: 0, inquiries30d: 0 }
  const id = entityId.trim()
  if (!id || isAnalyticsStorageDisabled()) return empty
  try {
    const now = Date.now()
    const pool = await getSharedPgPool()
    const { rows } = await pool.query<{
      visits_30d: number | string
      visits_7d: number | string
      inquiries_30d: number | string
    }>(ENTITY_VISIT_STATS_SQL, [id, new Date(now - 30 * DAY_MS), new Date(now - 7 * DAY_MS)])
    const row = rows[0]
    return {
      visits30d: Number(row?.visits_30d ?? 0),
      visits7d: Number(row?.visits_7d ?? 0),
      inquiries30d: Number(row?.inquiries_30d ?? 0),
    }
  } catch (error) {
    console.warn('getEntityVisitStats failed', error)
    return empty
  }
}
