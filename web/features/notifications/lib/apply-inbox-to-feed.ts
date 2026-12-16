import {
  NotificationChannel,
  NotificationPriority,
  NotificationStatus,
  NotificationTrigger,
  NotificationType,
  type Notification,
} from '@/features/notifications/types'

export type ListTypeFilter = 'all' | 'unread' | NotificationType

/** Multi-select inbox filter. `types` empty means every type. */
export type InboxListFilter =
  | ListTypeFilter
  | { unreadOnly?: boolean; types?: NotificationType[] }

function resolveInboxFilter(filter: InboxListFilter): {
  unreadOnly: boolean
  types: NotificationType[] | null
} {
  if (filter === 'all') return { unreadOnly: false, types: null }
  if (filter === 'unread') return { unreadOnly: true, types: null }
  if (typeof filter === 'string') return { unreadOnly: false, types: [filter] }
  const types = (filter.types ?? []).filter(Boolean)
  return {
    unreadOnly: Boolean(filter.unreadOnly),
    types: types.length > 0 ? types : null,
  }
}

/**
 * Apply one inbox tunnel payload to the rows already on screen.
 * The payload is the row. Callers must not refetch the list for this event.
 */
export function applyInboxToFeed(
  items: Notification[],
  payload: Record<string, unknown>,
  typeFilter: InboxListFilter,
): Notification[] {
  const resolved = resolveInboxFilter(typeFilter)
  const action = String(payload.action ?? payload.type ?? 'notification')

  if (action === 'read' && payload.notificationId) {
    const id = String(payload.notificationId)
    if (resolved.unreadOnly) return items.filter((item) => item.id !== id)
    return items.map((item) =>
      item.id === id
        ? { ...item, status: NotificationStatus.READ, readAt: item.readAt ?? new Date() }
        : item,
    )
  }

  if (action === 'read_all') {
    if (resolved.unreadOnly) return []
    const readAt = new Date()
    return items.map((item) => ({
      ...item,
      status: NotificationStatus.READ,
      readAt: item.readAt ?? readAt,
    }))
  }

  if (action === 'delete' && payload.notificationId) {
    const id = String(payload.notificationId)
    return items.filter((item) => item.id !== id)
  }

  // SD5 undo: a restored row comes back with its full payload.
  if (action === 'restore') {
    const incoming = payload.notification as
      | (Partial<Notification> & { id?: string; title?: string })
      | undefined
    if (!incoming?.id || !incoming.title) return items

    const mapped = mapIncomingRow(incoming as Partial<Notification> & { id: string; title: string })

    // Respect the active type filter, same as new arrivals.
    if (resolved.types && !resolved.types.includes(mapped.type)) {
      return items
    }

    // A restored READ row must not surface inside the "unread" list.
    if (resolved.unreadOnly && (mapped.readAt || mapped.status === NotificationStatus.READ)) {
      return items
    }

    // Restored rows return to the top (newest-first feeds) — acceptable UX.
    return [mapped, ...items.filter((item) => item.id !== mapped.id)]
  }

  if (action !== 'notification') return items

  const incoming = payload.notification as
    | (Partial<Notification> & { id?: string; title?: string })
    | undefined
  if (!incoming?.id || !incoming.title) return items

  const incomingType = (incoming.type as NotificationType) ?? NotificationType.SYSTEM_UPDATE
  if (resolved.types && !resolved.types.includes(incomingType)) {
    return items
  }

  const mapped = mapIncomingRow(incoming as Partial<Notification> & { id: string; title: string })

  // Skip rows the current filter would hide anyway: an already-read
  // notification must not surface inside the "unread" list.
  if (resolved.unreadOnly && (mapped.readAt || mapped.status === NotificationStatus.READ)) {
    return items
  }

  return [mapped, ...items.filter((item) => item.id !== mapped.id)]
}

/**
 * Map a partial inbox payload to a full feed row. Shared by the
 * `notification` (new arrival) and `restore` (SD5 undo) branches.
 */
function mapIncomingRow(
  incoming: Partial<Notification> & { id: string; title: string },
): Notification {
  const incomingType = (incoming.type as NotificationType) ?? NotificationType.SYSTEM_UPDATE

  return {
    id: incoming.id,
    userId: incoming.userId ?? '',
    title: incoming.title,
    body: incoming.body ?? '',
    type: incomingType,
    priority: (incoming.priority as NotificationPriority) ?? NotificationPriority.NORMAL,
    status: (incoming.status as NotificationStatus) ?? NotificationStatus.SENT,
    trigger: (incoming.trigger as NotificationTrigger) ?? NotificationTrigger.SYSTEM_EVENT,
    channels: (incoming.channels as NotificationChannel[]) ?? [NotificationChannel.IN_APP],
    deliveries: incoming.deliveries ?? [],
    data: incoming.data ?? {},
    createdAt: incoming.createdAt ? new Date(incoming.createdAt) : new Date(),
    readAt: incoming.readAt ? new Date(incoming.readAt) : undefined,
    actionText: incoming.actionText,
    actionUrl: incoming.actionUrl,
  }
}
