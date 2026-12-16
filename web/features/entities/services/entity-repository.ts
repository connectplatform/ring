import 'server-only'

import { db } from '@/lib/database'
import type {
  DatabaseFilter,
  DatabaseOrderBy,
  DatabasePagination,
} from '@/lib/database/interfaces/IDatabaseService'
import { notDeletedEntityFilter } from '@/features/entities/lib/entity-lifecycle'

/**
 * Entity repository — the lower-layer default for excluding soft-deleted entities.
 *
 * Every user-facing read of the `entities` collection should go through these helpers:
 * they prepend `notDeletedEntityFilter()` so a deleted entity cannot leak through a
 * forgotten call site. Admin-only reads that must see deleted rows use the `*IncludingDeleted`
 * variants explicitly.
 *
 * Raw rows are returned (flat `{ id, ...fields }`); map with `mapDbDocumentToSerializedEntity`.
 */

export type EntityQuerySpec = {
  filters?: DatabaseFilter[]
  orderBy?: DatabaseOrderBy[]
  pagination?: DatabasePagination
}

export async function queryActiveEntities<T extends Record<string, unknown> = Record<string, unknown>>(
  spec: EntityQuerySpec = {},
) {
  return db().queryDocs<T & { id: string }>({
    collection: 'entities',
    filters: [notDeletedEntityFilter(), ...(spec.filters ?? [])],
    orderBy: spec.orderBy,
    pagination: spec.pagination,
  })
}

export async function countActiveEntities(filters: DatabaseFilter[] = []) {
  return db().countDocs('entities', [notDeletedEntityFilter(), ...filters])
}

/** Find one entity; returns `null` when missing or soft-deleted. */
export async function findActiveEntityById<T extends Record<string, unknown> = Record<string, unknown>>(
  id: string,
): Promise<(T & { id: string }) | null> {
  const result = await db().findDocById<T & { id: string }>('entities', id)
  if (!result.success || !result.data) return null
  if (result.data.status === 'deleted') return null
  return result.data
}

// --- Admin-only variants: include soft-deleted rows -------------------------------------------

export async function queryEntitiesIncludingDeleted<
  T extends Record<string, unknown> = Record<string, unknown>,
>(spec: EntityQuerySpec = {}) {
  return db().queryDocs<T & { id: string }>({
    collection: 'entities',
    filters: spec.filters,
    orderBy: spec.orderBy,
    pagination: spec.pagination,
  })
}

export async function countEntitiesIncludingDeleted(filters: DatabaseFilter[] = []) {
  return db().countDocs('entities', filters)
}
