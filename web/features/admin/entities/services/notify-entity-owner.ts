import 'server-only'

import { ROUTES } from '@/constants/routes'
import { createNotification } from '@/features/notifications/services/notification-service'
import {
  NotificationPriority,
  NotificationType,
} from '@/features/notifications/types'

/** Tell the entity owner that an admin deleted or restored their entity. */
export async function notifyEntityOwner(input: {
  ownerId: string | null | undefined
  entityId: string
  entityName: string
  actorUserId: string
  event: 'entity_deleted' | 'entity_restored'
}): Promise<void> {
  if (!input.ownerId) return
  const deleted = input.event === 'entity_deleted'
  try {
    await createNotification({
      userId: input.ownerId,
      type: NotificationType.ENTITY_UPDATED,
      priority: NotificationPriority.NORMAL,
      title: deleted ? `${input.entityName} was removed` : `${input.entityName} was restored`,
      body: deleted
        ? `An administrator removed ${input.entityName} from the directory.`
        : `An administrator restored ${input.entityName} to the directory.`,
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
    console.warn(`notifyEntityOwner (${input.event}): notification failed`, error)
  }
}
