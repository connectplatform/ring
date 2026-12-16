import type { DatabaseFilter } from '@/lib/database/interfaces/IDatabaseService'

/**
 * Entity lifecycle — soft delete SSOT.
 *
 * "Deleted" entities are marked, not removed (same convention as news and notifications):
 *   status: 'deleted', deletedAt, deletedBy
 * They stay hidden from every public and member read path until restored, and are purged
 * by the `cleanup-entities-deleted` cron once past the retention window.
 */

export type EntityLifecycleStatus = 'active' | 'deleted'

export const ENTITY_STATUS_DELETED = 'deleted'

/** Soft-delete retention before the purge cron hard-deletes (days). */
export const ENTITY_DELETED_RETENTION_DAYS = 90

/** True when the row is explicitly marked deleted. Missing `status` means active. */
export function isEntityDeleted(row: unknown): boolean {
  return (
    typeof row === 'object' &&
    row !== null &&
    (row as { status?: unknown }).status === ENTITY_STATUS_DELETED
  )
}

/**
 * DB filter that selects every entity which is not marked deleted.
 *
 * `missingMatches` is required: most entities never store `status`, and a plain
 * `status != 'deleted'` comparison drops rows where the key is absent.
 */
export function notDeletedEntityFilter(): DatabaseFilter {
  return {
    field: 'status',
    operator: '!=',
    value: ENTITY_STATUS_DELETED,
    missingMatches: true,
  }
}

/** DB filter that selects only entities marked deleted (admin "Deleted" view). */
export function deletedEntityFilter(): DatabaseFilter {
  return { field: 'status', operator: '=', value: ENTITY_STATUS_DELETED }
}

/** Patch applied when an entity is soft-deleted. */
export function markEntityDeletedPatch(actorId: string) {
  const now = new Date().toISOString()
  return {
    status: ENTITY_STATUS_DELETED,
    deletedAt: now,
    deletedBy: actorId,
    lastUpdated: now,
    lastUpdatedBy: actorId,
  }
}

/** Patch applied when a deleted entity is restored. */
export function restoreEntityPatch(actorId: string) {
  const now = new Date().toISOString()
  return {
    status: 'active',
    deletedAt: null,
    deletedBy: null,
    lastUpdated: now,
    lastUpdatedBy: actorId,
  }
}

/** Prepend the "not deleted" filter to a caller's filters. */
export function withNotDeletedEntities<T extends DatabaseFilter>(filters: T[] = []): DatabaseFilter[] {
  return [notDeletedEntityFilter(), ...filters]
}
