/**
 * Delete Entity Service
 *
 * Soft-deletes an entity: the row is marked `status: 'deleted'` with `deletedAt` /
 * `deletedBy` and stays hidden from every public and member read path until restored.
 * The `cleanup-entities-deleted` cron hard-purges it after the retention window.
 *
 * Entities with dependencies (linked opportunities, child entities, an activated store)
 * cannot be deleted — `EntityDependencyError` tells the caller what is holding the entity.
 * Uses the DatabaseService abstraction layer.
 */

import { auth } from '@/auth'
import { assertKnownUserRole, hasConfidentialAccess, isPlatformAdmin } from '@/features/auth/user-role'
import type { Entity } from '@/features/entities/types'
import { checkEntityOwnership } from '@/features/entities/utils/entity-utils'
import { syncEntityDiscovery } from '@/features/entities/lib/entity-mutation-sync'
import { markEntityDeletedPatch } from '@/features/entities/lib/entity-lifecycle'
import {
  describeEntityDependencies,
  getEntityDependencies,
  hasEntityDependencies,
  type EntityDependencyDetail,
} from '@/features/entities/lib/entity-dependencies'
import { db } from '@/lib/database'

export class EntityDependencyError extends Error {
  constructor(public readonly dependencies: EntityDependencyDetail[]) {
    super(
      `Entity cannot be deleted while it has ` +
        dependencies.map((item) => `${item.kind} (${item.count})`).join(', '),
    )
    this.name = 'EntityDependencyError'
  }
}

/**
 * Soft-deletes an entity by its ID.
 *
 * Access control:
 * - platform admins may delete any entity;
 * - other users may only delete entities they own;
 * - confidential entities additionally require confidential access.
 *
 * @param {string} id - The unique identifier of the entity to delete.
 * @returns {Promise<boolean>} Resolves to true when the entity is (or already was) deleted.
 * @throws {EntityDependencyError} When linked opportunities, child entities or an activated store keep the entity in use.
 */
export async function deleteEntity(id: string): Promise<boolean> {
  const session = await auth()
  if (!session || !session.user) {
    throw new Error('Unauthorized access')
  }

  const userId = session.user.id
  const userRole = assertKnownUserRole(session.user.role)

  const entityResult = await db().findDocById<Entity & { id: string }>('entities', id)
  if (!entityResult.success || !entityResult.data) {
    throw new Error(`Entity with ID ${id} not found.`)
  }

  const entity = entityResult.data

  const isOwner = await checkEntityOwnership(userId, id)
  if (!isPlatformAdmin(userRole) && !isOwner) {
    console.error(`deleteEntity: user ${userId} attempted to delete entity ${id} without permission`)
    throw new Error('You do not have permission to delete this entity.')
  }

  if (entity.isConfidential && !hasConfidentialAccess(userRole)) {
    console.error(`deleteEntity: user ${userId} attempted to delete confidential entity ${id}`)
    throw new Error('You do not have permission to delete confidential entities.')
  }

  // Idempotent: an already-deleted entity needs no second write.
  if (entity.status === 'deleted') return true

  const dependencies = await getEntityDependencies(entity)
  if (hasEntityDependencies(dependencies)) {
    throw new EntityDependencyError(describeEntityDependencies(dependencies))
  }

  const patch = markEntityDeletedPatch(userId)
  const updateResult = await db().updateDoc('entities', id, patch, { merge: true })
  if (!updateResult.success) {
    throw updateResult.error || new Error('Failed to delete entity')
  }

  await syncEntityDiscovery({ entityId: id, event: 'deleted' })
  return true
}
