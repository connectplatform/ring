/**
 * Restore Entity Service
 *
 * Clears the soft-delete marker on an entity so it becomes visible again.
 * Platform admins only — owners restore through support.
 */

import { auth } from '@/auth'
import { assertKnownUserRole, isPlatformAdmin } from '@/features/auth/user-role'
import type { Entity } from '@/features/entities/types'
import { restoreEntityPatch } from '@/features/entities/lib/entity-lifecycle'
import { syncEntityDiscovery } from '@/features/entities/lib/entity-mutation-sync'
import { db } from '@/lib/database'

/**
 * @param {string} id - The unique identifier of the soft-deleted entity.
 * @returns {Promise<boolean>} Resolves to true when the entity is (or already was) active.
 * @throws {Error} When the caller is not a platform admin or the entity does not exist.
 */
export async function restoreEntity(id: string): Promise<boolean> {
  const session = await auth()
  if (!session?.user?.id) {
    throw new Error('Unauthorized access')
  }

  const userRole = assertKnownUserRole(session.user.role)
  if (!isPlatformAdmin(userRole)) {
    throw new Error('Admin access required')
  }

  const entityResult = await db().findDocById<Entity & { id: string }>('entities', id)
  if (!entityResult.success || !entityResult.data) {
    throw new Error(`Entity with ID ${id} not found.`)
  }

  if (entityResult.data.status !== 'deleted') return true

  const updateResult = await db().updateDoc(
    'entities',
    id,
    restoreEntityPatch(session.user.id),
    { merge: true },
  )
  if (!updateResult.success) {
    throw updateResult.error || new Error('Failed to restore entity')
  }

  await syncEntityDiscovery({ entityId: id, event: 'updated' })
  return true
}
