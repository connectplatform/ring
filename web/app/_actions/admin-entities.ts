'use server'

import {
  getAdminEntity,
  getAdminEntityActivity,
  listAdminEntitiesPage,
  type AdminEntityCounts,
  type AdminEntityListFilters,
  type AdminEntityListItem,
} from '@/features/admin/entities/services/admin-list-entities'
import {
  getAdminEntityAnalytics,
  type AdminEntityAnalytics,
  type AdminEntityAnalyticsRange,
} from '@/features/admin/entities/services/admin-entity-analytics'

/**
 * Read actions for the Entities admin hub. First page is loaded on the server;
 * "load more" and mutations run over REST (same split as /admin/users).
 */

async function loadPage(input?: { limit?: number; offset?: number; filters?: AdminEntityListFilters }) {
  const page = await listAdminEntitiesPage(input)
  return {
    items: page.items,
    hasMore: page.hasMore,
    nextOffset: page.nextOffset,
    totalCount: page.totalCount,
    counts: page.counts,
  }
}

export type AdminEntitiesPage = Awaited<ReturnType<typeof loadPage>>

export async function listAdminEntities(input?: {
  limit?: number
  offset?: number
  filters?: AdminEntityListFilters
}): Promise<AdminEntitiesPage> {
  return loadPage(input)
}

export async function loadMoreAdminEntities(input: {
  offset: number
  limit?: number
  filters?: AdminEntityListFilters
}): Promise<
  | ({ success: true } & AdminEntitiesPage)
  | { success: false; error: string; items: AdminEntityListItem[]; hasMore: boolean; nextOffset: number; totalCount: number; counts: AdminEntityCounts }
> {
  try {
    const page = await loadPage(input)
    return { success: true as const, ...page }
  } catch (error) {
    return {
      success: false as const,
      error: error instanceof Error ? error.message : 'Failed to load entities',
      items: [],
      hasMore: false,
      nextOffset: input.offset ?? 0,
      totalCount: 0,
      counts: { active: 0, deleted: 0, blocked: 0, pendingVerification: 0, withStore: 0 },
    }
  }
}

export async function getAdminEntitiesAnalytics(range: AdminEntityAnalyticsRange = '30d'): Promise<AdminEntityAnalytics> {
  return getAdminEntityAnalytics(range)
}

/** Entity + owner + representatives for the admin detail and edit pages (deleted rows included). */
export async function getAdminEntityForPage(entityId: string) {
  return getAdminEntity(entityId)
}

export async function getAdminEntityActivityFeed() {
  return getAdminEntityActivity()
}
