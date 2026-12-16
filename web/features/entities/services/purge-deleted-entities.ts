/**
 * Purge Deleted Entities — Cron Handler
 *
 * Hard-purges entities that have been soft-deleted (status='deleted') for longer than
 * the retention window (ENTITY_DELETED_RETENTION_DAYS). This keeps a restore window for
 * admins while preventing unbounded growth.
 *
 * READS:   entities where status == 'deleted' AND deletedAt < retention cutoff
 * WRITES:  hard delete of matched documents via db()
 * SAFETY:  idempotent, max 500 documents per run, entities that gained dependencies are skipped
 */
import 'server-only'

import { db } from '@/lib/database'
import {
  ENTITY_DELETED_RETENTION_DAYS,
  ENTITY_STATUS_DELETED,
} from '@/features/entities/lib/entity-lifecycle'
import {
  getEntityDependencies,
  hasEntityDependencies,
} from '@/features/entities/lib/entity-dependencies'

const MAX_PURGE_BATCH = 500

export interface PurgeDeletedEntitiesResult {
  purged: number
  skipped: number
  duration: number
  note: string
}

export async function purgeDeletedEntities(
  retentionDays: number = ENTITY_DELETED_RETENTION_DAYS,
): Promise<PurgeDeletedEntitiesResult> {
  const startTime = Date.now()
  const cutoff = new Date(Date.now() - retentionDays * 24 * 60 * 60 * 1000)

  const result = await db().findDocs<{
    status?: string
    deletedAt?: Date | string
    storeActivated?: boolean
    opportunities?: string[]
  }>(
    'entities',
    [
      { field: 'status', operator: '==', value: ENTITY_STATUS_DELETED },
      { field: 'deletedAt', operator: '<', value: cutoff },
    ],
    { limit: MAX_PURGE_BATCH },
  )

  if (!result.success) {
    throw result.error || new Error('Failed to query soft-deleted entities for purge')
  }

  const rows = result.data ?? []
  let purged = 0
  let skipped = 0

  for (const row of rows) {
    if (!row.id) continue
    // An entity can acquire dependencies while parked in the deleted state; never purge those.
    const dependencies = await getEntityDependencies({
      id: row.id,
      storeActivated: row.storeActivated,
      opportunities: row.opportunities,
    })
    if (hasEntityDependencies(dependencies)) {
      skipped += 1
      continue
    }
    const del = await db().deleteDoc('entities', row.id)
    if (del.success) purged += 1
  }

  return {
    purged,
    skipped,
    duration: Date.now() - startTime,
    note:
      rows.length === 0
        ? 'No entities eligible for final purge'
        : `Purged ${purged} entities soft-deleted before ${cutoff.toISOString().split('T')[0]} ` +
          `(${retentionDays}-day retention), skipped ${skipped} with dependencies`,
  }
}
