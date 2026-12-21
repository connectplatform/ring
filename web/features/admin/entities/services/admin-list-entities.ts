import 'server-only'

import type { DatabaseFilter } from '@/lib/database/interfaces/IDatabaseService'
import { db } from '@/lib/database'
import type { SerializedEntity } from '@/features/entities/types'
import {
  ENTITY_STATUS_DELETED,
  notDeletedEntityFilter,
} from '@/features/entities/lib/entity-lifecycle'
import {
  countEntitiesIncludingDeleted,
  queryActiveEntities,
  queryEntitiesIncludingDeleted,
} from '@/features/entities/services/entity-repository'
import {
  loadUserRefs,
  requireEntityAdmin,
  type AdminEntityUserRef,
} from '@/features/admin/entities/services/admin-entity-access'

export const ADMIN_ENTITIES_PAGE_SIZE = 50
export const ADMIN_ENTITIES_MAX_PAGE_SIZE = 100

export type AdminEntityLifecycle = 'active' | 'deleted' | 'all'
export type AdminEntityVerificationFilter = 'none' | 'pending' | 'under_review' | 'verified' | 'rejected'

export interface AdminEntityListFilters {
  /** Name / contact email / id search. */
  q?: string
  type?: string
  verificationStatus?: AdminEntityVerificationFilter
  moderationStatus?: 'active' | 'reported' | 'under_review' | 'blocked'
  lifecycle?: AdminEntityLifecycle
  ownerId?: string
}

export interface AdminEntityListItem {
  id: string
  name: string
  type: string
  logo: string | null
  location: string
  contactEmail: string | null
  website: string | null
  ownerId: string | null
  owner: AdminEntityUserRef | null
  /** Everyone on the entity except the owner (`addedBy`). */
  memberCount: number
  verificationStatus: AdminEntityVerificationFilter
  moderationStatus: 'active' | 'reported' | 'under_review' | 'blocked'
  lifecycle: 'active' | 'deleted'
  deletedAt: string | null
  deletedBy: string | null
  storeActivated: boolean
  /** Linked opportunities, child entities or an activated store keep the entity in use. */
  hasDependencies: boolean
  dependencySummary: string[]
  dateAdded: string
  lastUpdated: string
}

export interface AdminEntityCounts {
  active: number
  deleted: number
  blocked: number
  pendingVerification: number
  withStore: number
}

export interface AdminEntityListPage {
  items: AdminEntityListItem[]
  hasMore: boolean
  nextOffset: number
  totalCount: number
  counts: AdminEntityCounts
}

type EntityRow = Record<string, unknown> & { id: string }

const VERIFICATION_SET: AdminEntityVerificationFilter[] = [
  'pending',
  'under_review',
  'verified',
  'rejected',
]

function lifecycleFilters(lifecycle: AdminEntityLifecycle): DatabaseFilter[] {
  if (lifecycle === 'deleted') {
    return [{ field: 'status', operator: '=', value: ENTITY_STATUS_DELETED }]
  }
  if (lifecycle === 'active') return [notDeletedEntityFilter()]
  return []
}

function verificationFilter(value: AdminEntityVerificationFilter): DatabaseFilter {
  if (value === 'none') {
    // Rows without the key are "unverified" too.
    return { field: 'verificationStatus', operator: 'not-in', value: VERIFICATION_SET, missingMatches: true }
  }
  return { field: 'verificationStatus', operator: '=', value }
}

/** Ids of entities (from `ids`) that have linked opportunities or child entities. */
async function loadDependencyIdSets(ids: string[]): Promise<{ withOpportunities: Set<string>; withChildren: Set<string> }> {
  const withOpportunities = new Set<string>()
  const withChildren = new Set<string>()
  if (ids.length === 0) return { withOpportunities, withChildren }

  const [opportunities, children] = await Promise.all([
    db().findDocs<EntityRow>('opportunities', [
      { field: 'organizationId', operator: 'in', value: ids },
    ]),
    queryActiveEntities({
      filters: [{ field: 'parentEntityId', operator: 'in', value: ids }],
      pagination: { limit: ADMIN_ENTITIES_MAX_PAGE_SIZE },
    }),
  ])
  for (const row of opportunities.success && opportunities.data ? opportunities.data : []) {
    const organizationId = String(row.organizationId ?? '')
    if (organizationId) withOpportunities.add(organizationId)
  }
  for (const row of children.success && children.data ? children.data : []) {
    const parentId = String(row.parentEntityId ?? '')
    if (parentId) withChildren.add(parentId)
  }
  return { withOpportunities, withChildren }
}

/**
 * Admin entity directory page. Admins can list deleted entities via `lifecycle`.
 */
export async function listAdminEntitiesPage(input?: {
  limit?: number
  offset?: number
  filters?: AdminEntityListFilters
}): Promise<AdminEntityListPage> {
  await requireEntityAdmin()

  const limit = Math.min(Math.max(input?.limit ?? ADMIN_ENTITIES_PAGE_SIZE, 1), ADMIN_ENTITIES_MAX_PAGE_SIZE)
  const offset = Math.max(input?.offset ?? 0, 0)
  const f = input?.filters ?? {}
  const lifecycle: AdminEntityLifecycle = f.lifecycle ?? 'active'

  const filters: DatabaseFilter[] = [...lifecycleFilters(lifecycle)]
  const q = f.q?.trim()
  if (q) {
    filters.push(
      q.includes('@')
        ? { field: 'contactEmail', operator: 'ilike', value: `%${q}%` }
        : { field: 'name', operator: 'ilike', value: `%${q}%` },
    )
  }
  if (f.type) filters.push({ field: 'type', operator: '=', value: f.type })
  if (f.verificationStatus) filters.push(verificationFilter(f.verificationStatus))
  if (f.moderationStatus) filters.push({ field: 'moderationStatus', operator: '=', value: f.moderationStatus })
  if (f.ownerId) filters.push({ field: 'addedBy', operator: '=', value: f.ownerId })

  const [countResult, counts, pageResult] = await Promise.all([
    countEntitiesIncludingDeleted(filters),
    getAdminEntityCounts(),
    queryEntitiesIncludingDeleted({
      filters,
      orderBy: [{ field: 'dateAdded', direction: 'desc' }],
      pagination: { limit, offset },
    }),
  ])

  if (!pageResult.success || !pageResult.data) {
    throw pageResult.error || new Error('Failed to load entities')
  }
  const rows: EntityRow[] = pageResult.data

  const [deps, users] = await Promise.all([
    loadDependencyIdSets(rows.map((row) => row.id)),
    loadUserRefs(rows.flatMap((row) => [String(row.addedBy ?? ''), ...(Array.isArray(row.members) ? (row.members as string[]) : [])])),
  ])

  const items = rows.map((row) => {
    const ownerId = row.addedBy ? String(row.addedBy) : null
    const dependencySummary: string[] = []
    if (deps.withOpportunities.has(row.id)) dependencySummary.push('opportunities')
    if (deps.withChildren.has(row.id)) dependencySummary.push('childEntities')
    if (row.storeActivated === true) dependencySummary.push('store')
    return {
      id: row.id,
      name: String(row.name ?? ''),
      type: String(row.type ?? 'other'),
      logo: typeof row.logo === 'string' && row.logo ? row.logo : null,
      location: String(row.location ?? ''),
      contactEmail: typeof row.contactEmail === 'string' && row.contactEmail ? row.contactEmail : null,
      website: typeof row.website === 'string' && row.website ? row.website : null,
      ownerId,
      owner: ownerId ? users.get(ownerId) ?? null : null,
      memberCount: Array.isArray(row.members)
        ? (row.members as unknown[]).filter((id) => id !== row.addedBy).length
        : 0,
      verificationStatus: (row.verificationStatus as AdminEntityVerificationFilter) ?? 'none',
      moderationStatus: (row.moderationStatus as AdminEntityListItem['moderationStatus']) ?? 'active',
      lifecycle: row.status === ENTITY_STATUS_DELETED ? ('deleted' as const) : ('active' as const),
      deletedAt: typeof row.deletedAt === 'string' ? row.deletedAt : null,
      deletedBy: typeof row.deletedBy === 'string' ? row.deletedBy : null,
      storeActivated: row.storeActivated === true,
      hasDependencies: dependencySummary.length > 0,
      dependencySummary,
      dateAdded: String(row.dateAdded ?? ''),
      lastUpdated: String(row.lastUpdated ?? ''),
    }
  })

  return {
    items,
    hasMore: items.length >= limit,
    nextOffset: items.length >= limit ? offset + items.length : offset,
    totalCount: countResult.success ? countResult.data ?? 0 : items.length,
    counts,
  }
}

/** Lifecycle and queue counters for the Entities hub. */
export async function getAdminEntityCounts(): Promise<AdminEntityCounts> {
  const active = notDeletedEntityFilter()
  const [activeCount, deletedCount, blockedCount, pendingCount, underReviewCount, storeCount] = await Promise.all([
    countEntitiesIncludingDeleted([active]),
    countEntitiesIncludingDeleted([{ field: 'status', operator: '=', value: ENTITY_STATUS_DELETED }]),
    countEntitiesIncludingDeleted([active, { field: 'moderationStatus', operator: '=', value: 'blocked' }]),
    countEntitiesIncludingDeleted([active, { field: 'verificationStatus', operator: '=', value: 'pending' }]),
    countEntitiesIncludingDeleted([active, { field: 'verificationStatus', operator: '=', value: 'under_review' }]),
    countEntitiesIncludingDeleted([active, { field: 'storeActivated', operator: '=', value: true }]),
  ])
  const value = (r: { success: boolean; data?: number }) => (r.success ? r.data ?? 0 : 0)
  return {
    active: value(activeCount),
    deleted: value(deletedCount),
    blocked: value(blockedCount),
    pendingVerification: value(pendingCount) + value(underReviewCount),
    withStore: value(storeCount),
  }
}

/** Most recently changed entities — feeds the Overview tab activity list. */
export async function getAdminEntityActivity(limit = 15): Promise<
  Array<{ id: string; name: string; type: string; lifecycle: 'active' | 'deleted'; lastUpdated: string; lastUpdatedBy: string | null }>
> {
  await requireEntityAdmin()
  const result = await queryEntitiesIncludingDeleted({
    orderBy: [{ field: 'lastUpdated', direction: 'desc' }],
    pagination: { limit },
  })
  if (!result.success || !result.data) return []
  return result.data.map((row) => ({
    id: row.id,
    name: String(row.name ?? ''),
    type: String(row.type ?? 'other'),
    lifecycle: row.status === ENTITY_STATUS_DELETED ? 'deleted' : 'active',
    lastUpdated: String(row.lastUpdated ?? ''),
    lastUpdatedBy: typeof row.lastUpdatedBy === 'string' ? row.lastUpdatedBy : null,
  }))
}

/** One entity for the admin detail/edit pages — deleted rows included. */
export async function getAdminEntity(entityId: string): Promise<{
  entity: SerializedEntity
  owner: AdminEntityUserRef | null
  representatives: Array<{ user: AdminEntityUserRef; role: 'ADMIN' | 'MEMBER' | 'OWNER' | 'warehouse-manager' }>
  parent: { id: string; name: string } | null
  hasDependencies: boolean
  dependencySummary: string[]
}> {
  await requireEntityAdmin()

  const result = await db().findDocById<EntityRow>('entities', entityId)
  if (!result.success || !result.data) {
    throw new Error('Entity not found')
  }
  const row = result.data
  const entity = row as unknown as SerializedEntity

  const memberIds = Array.isArray(row.members) ? (row.members as string[]) : []
  const [users, deps, parent] = await Promise.all([
    loadUserRefs([String(row.addedBy ?? ''), ...memberIds, ...Object.keys((row.memberRoles as Record<string, string>) ?? {})]),
    loadDependencyIdSets([entityId]),
    row.parentEntityId
      ? queryEntitiesIncludingDeleted<{ name?: string }>({
          filters: [{ field: 'id', operator: 'in', value: [String(row.parentEntityId)] }],
          pagination: { limit: 1 },
        })
      : Promise.resolve(null),
  ])

  const storedRoles = (row.memberRoles as Record<string, string>) ?? {}
  const representativeIds = [...new Set([...memberIds, ...Object.keys(storedRoles)])].filter(
    (id) => id !== row.addedBy,
  )

  const dependencySummary: string[] = []
  if (deps.withOpportunities.has(entityId)) dependencySummary.push('opportunities')
  if (deps.withChildren.has(entityId)) dependencySummary.push('childEntities')
  if (row.storeActivated === true) dependencySummary.push('store')

  const parentRow = parent?.success && parent.data && parent.data[0] ? parent.data[0] : null

  return {
    entity,
    owner: row.addedBy ? users.get(String(row.addedBy)) ?? null : null,
    representatives: representativeIds.map((id) => ({
      user: users.get(id) ?? { id, name: null, email: null, photoURL: null },
      role: (storedRoles[id] === 'ADMIN' || storedRoles[id] === 'OWNER' || storedRoles[id] === 'warehouse-manager'
        ? storedRoles[id]
        : 'MEMBER') as 'ADMIN' | 'MEMBER' | 'OWNER' | 'warehouse-manager'
        | 'OWNER',
    })),
    parent: parentRow ? { id: String(row.parentEntityId), name: String(parentRow.name ?? '') } : null,
    hasDependencies: dependencySummary.length > 0,
    dependencySummary,
  }
}
