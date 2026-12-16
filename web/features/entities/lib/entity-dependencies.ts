import 'server-only'

import { db } from '@/lib/database'
import { queryActiveEntities } from '@/features/entities/services/entity-repository'

/**
 * Records that keep an entity "in use".
 *
 * An entity with dependencies cannot be deleted — it can only be suspended
 * (suspension is a UI placeholder until the dependency suspension algorithm lands).
 */
export interface EntityDependencies {
  /** Opportunities linked through `organizationId` on the opportunity record. */
  opportunities: number
  /** Active entities whose `parentEntityId` points at this entity. */
  childEntities: number
  /** The entity has an activated multi-vendor store. */
  storeActivated: boolean
}

export function hasEntityDependencies(deps: EntityDependencies): boolean {
  return deps.opportunities > 0 || deps.childEntities > 0 || deps.storeActivated
}

export type EntityDependencyKind = 'opportunities' | 'childEntities' | 'store'

/** Machine-readable dependency list — clients localize the labels themselves. */
export interface EntityDependencyDetail {
  kind: EntityDependencyKind
  count: number
}

export function describeEntityDependencies(deps: EntityDependencies): EntityDependencyDetail[] {
  const out: EntityDependencyDetail[] = []
  if (deps.opportunities > 0) out.push({ kind: 'opportunities', count: deps.opportunities })
  if (deps.childEntities > 0) out.push({ kind: 'childEntities', count: deps.childEntities })
  if (deps.storeActivated) out.push({ kind: 'store', count: 1 })
  return out
}

export async function getEntityDependencies(entity: {
  id: string
  storeActivated?: boolean
  opportunities?: string[]
}): Promise<EntityDependencies> {
  let opportunities = Array.isArray(entity.opportunities) ? entity.opportunities.length : 0
  try {
    const counted = await db().countDocs('opportunities', [
      { field: 'organizationId', operator: '=', value: entity.id },
    ])
    if (counted.success) opportunities = Math.max(opportunities, counted.data ?? 0)
  } catch (error) {
    console.warn('getEntityDependencies: opportunity count failed', error)
  }

  let childEntities = 0
  try {
    const children = await queryActiveEntities({
      filters: [{ field: 'parentEntityId', operator: '=', value: entity.id }],
      pagination: { limit: 1 },
    })
    childEntities = children.success && children.data ? children.data.length : 0
    if (childEntities > 0) {
      const counted = await db().countDocs('entities', [
        { field: 'parentEntityId', operator: '=', value: entity.id },
      ])
      if (counted.success) childEntities = counted.data ?? childEntities
    }
  } catch (error) {
    console.warn('getEntityDependencies: child entity count failed', error)
  }

  return { opportunities, childEntities, storeActivated: Boolean(entity.storeActivated) }
}
