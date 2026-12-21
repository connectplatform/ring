import 'server-only'

import { z } from 'zod'
import { db } from '@/lib/database'
import { ROUTES } from '@/constants/routes'
import { syncEntityDiscovery } from '@/features/entities/lib/entity-mutation-sync'
import { createNotification } from '@/features/notifications/services/notification-service'
import {
  NotificationPriority,
  NotificationType,
} from '@/features/notifications/types'
import {
  AdminEntityNotFoundError,
  AdminEntityValidationError,
  loadActiveUser,
  loadUserRefs,
  requireEntityAdmin,
  type AdminEntityUserRef,
} from '@/features/admin/entities/services/admin-entity-access'

export type EntityRepresentativeRole = 'ADMIN' | 'MEMBER' | 'warehouse-manager'

export interface EntityRepresentative {
  user: AdminEntityUserRef
  role: EntityRepresentativeRole
}

const representativeSchema = z.object({
  userId: z.string().trim().min(1),
  role: z.enum(['ADMIN', 'MEMBER', 'warehouse-manager']),
})

export const setRepresentativesSchema = z
  .object({ representatives: z.array(representativeSchema).max(50) })
  .strict()

export const transferOwnerSchema = z.object({ userId: z.string().trim().min(1) }).strict()

type EntityRow = Record<string, unknown> & { id: string }
type StoredRoles = Record<string, 'OWNER' | 'ADMIN' | 'MEMBER' | 'warehouse-manager'>

async function loadEntityForAdmin(entityId: string): Promise<EntityRow> {
  const result = await db().findDocById<EntityRow>('entities', entityId)
  if (!result.success || !result.data) {
    throw new AdminEntityNotFoundError(entityId)
  }
  return result.data
}

function readMembers(row: EntityRow): string[] {
  return Array.isArray(row.members) ? (row.members as string[]) : []
}

function readRoles(row: EntityRow): StoredRoles {
  const raw = (row.memberRoles ?? {}) as Record<string, unknown>
  const out: StoredRoles = {}
  for (const [userId, role] of Object.entries(raw)) {
    if (role === 'OWNER' || role === 'ADMIN' || role === 'MEMBER' || role === 'warehouse-manager') {
      out[userId] = role
    }
  }
  return out
}

/** Owner (`addedBy`) plus every stored member with their effective role. */
async function listRepresentatives(row: EntityRow): Promise<EntityRepresentative[]> {
  const roles = readRoles(row)
  const ids = [...new Set([...readMembers(row), ...Object.keys(roles)])].filter((id) => id !== row.addedBy)
  const users = await loadUserRefs(ids)
  return ids.map((id) => ({
    user: users.get(id) ?? { id, name: null, email: null, photoURL: null },
    role:
      roles[id] === 'ADMIN' || roles[id] === 'warehouse-manager'
        ? roles[id]
        : 'MEMBER',
  }))
}

async function notifyEntityUser(input: {
  userId: string
  entityId: string
  entityName: string
  title: string
  body: string
  actorUserId: string
  event: string
}): Promise<void> {
  try {
    await createNotification({
      userId: input.userId,
      type: NotificationType.ENTITY_UPDATED,
      priority: NotificationPriority.NORMAL,
      title: input.title,
      body: input.body,
      actionText: 'View entity',
      actionUrl: ROUTES.ENTITY(input.entityId),
      data: {
        entityId: input.entityId,
        entityName: input.entityName,
        userId: input.actorUserId,
        metadata: { event: input.event },
      },
    })
  } catch (error) {
    console.warn(`notifyEntityUser (${input.event}): notification failed`, error)
  }
}

/**
 * Replace the representative list (everyone except the owner). The owner is implied by
 * `addedBy` and cannot be listed; listing the owner is a no-op.
 */
export async function setEntityRepresentatives(
  entityId: string,
  body: unknown,
): Promise<{ representatives: EntityRepresentative[] }> {
  const actorId = await requireEntityAdmin()
  const parsed = setRepresentativesSchema.safeParse(body)
  if (!parsed.success) {
    throw new AdminEntityValidationError('Invalid representatives payload')
  }

  const row = await loadEntityForAdmin(entityId)

  const nextMembers = new Set<string>()
  const nextRoles: StoredRoles = {}
  const ownerId = String(row.addedBy ?? '')

  for (const entry of parsed.data.representatives) {
    if (entry.userId === ownerId) continue
    if (!(await loadActiveUser(entry.userId))) {
      throw new AdminEntityValidationError('Representative not found or no longer active', {
        userId: entry.userId,
      })
    }
    nextMembers.add(entry.userId)
    // First occurrence wins when the same user is sent twice.
    if (!nextRoles[entry.userId]) nextRoles[entry.userId] = entry.role
  }

  const result = await db().updateDoc(
    'entities',
    entityId,
    { members: [...nextMembers], memberRoles: nextRoles, lastUpdatedBy: actorId },
    { merge: true },
  )
  if (!result.success) {
    throw result.error || new Error('Failed to update representatives')
  }

  const fresh = await db().findDocById<EntityRow>('entities', entityId)
  await syncEntityDiscovery({ entityId, event: 'updated', snippet: fresh.success ? fresh.data : null })
  return { representatives: await listRepresentatives(fresh.success && fresh.data ? fresh.data : row) }
}

/**
 * Move ownership (`addedBy`) to another user. The previous owner stays on the entity as ADMIN.
 */
export async function transferEntityOwnership(
  entityId: string,
  body: unknown,
): Promise<{ representatives: EntityRepresentative[] }> {
  const actorId = await requireEntityAdmin()
  const parsed = transferOwnerSchema.safeParse(body)
  if (!parsed.success) {
    throw new AdminEntityValidationError('Invalid transfer payload')
  }

  const row = await loadEntityForAdmin(entityId)
  const previousOwnerId = String(row.addedBy ?? '')
  const newOwnerId = parsed.data.userId

  if (newOwnerId === previousOwnerId) {
    throw new AdminEntityValidationError('This user already owns the entity', { userId: newOwnerId })
  }
  const newOwner = await requireActiveUserOrThrow(newOwnerId)

  const roles = readRoles(row)
  const members = new Set(readMembers(row))

  members.add(newOwnerId)
  delete roles[newOwnerId]
  if (previousOwnerId) {
    members.add(previousOwnerId)
    roles[previousOwnerId] = 'ADMIN'
  }

  const result = await db().updateDoc(
    'entities',
    entityId,
    {
      addedBy: newOwnerId,
      members: [...members],
      memberRoles: roles,
      lastUpdatedBy: actorId,
    },
    { merge: true },
  )
  if (!result.success) {
    throw result.error || new Error('Failed to transfer ownership')
  }

  const entityName = String(row.name ?? entityId)
  const previousOwnerName = previousOwnerId ? (await loadUserRefs([previousOwnerId])).get(previousOwnerId)?.name : null

  await notifyEntityUser({
    userId: newOwnerId,
    entityId,
    entityName,
    title: `You now own ${entityName}`,
    body: `${previousOwnerName || 'The previous owner'} transferred ownership of ${entityName} to you.`,
    actorUserId: actorId,
    event: 'entity_owner_transferred',
  })
  if (previousOwnerId) {
    await notifyEntityUser({
      userId: previousOwnerId,
      entityId,
      entityName,
      title: `Ownership of ${entityName} transferred`,
      body: `${newOwner.name || 'Another user'} is now the owner of ${entityName}. You remain an administrator.`,
      actorUserId: actorId,
      event: 'entity_owner_transferred',
    })
  }

  const fresh = await db().findDocById<EntityRow>('entities', entityId)
  await syncEntityDiscovery({ entityId, event: 'updated', snippet: fresh.success ? fresh.data : null })
  return { representatives: await listRepresentatives(fresh.success && fresh.data ? fresh.data : row) }
}

async function requireActiveUserOrThrow(userId: string): Promise<{ id: string; name: string | null }> {
  const user = await loadActiveUser(userId)
  if (!user) {
    throw new AdminEntityValidationError('User not found or no longer active', { userId })
  }
  return { id: String(user.id), name: (user.name as string | null) ?? null }
}
