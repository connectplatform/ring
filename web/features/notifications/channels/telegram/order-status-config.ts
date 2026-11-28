/**
 * `features.notifications.telegram.orders` resolver (ring-config, L1 < L2 < L3 merge).
 * Default: disabled. Statuses default to the five buyer-facing ones.
 */
import { getSystemConfigSnapshot } from '@/lib/ring-config-core'
import type { RingTelegramNotificationsConfig, TelegramOrderMessageStatus } from '@/lib/ring-config-types'

export const DEFAULT_TELEGRAM_ORDER_STATUSES: readonly TelegramOrderMessageStatus[] = [
  'paid',
  'processing',
  'shipped',
  'completed',
  'canceled',
]

export type ResolvedTelegramOrderMessagesConfig = {
  enabled: boolean
  statuses: TelegramOrderMessageStatus[]
}

export function isTelegramOrderMessageStatus(value: unknown): value is TelegramOrderMessageStatus {
  return typeof value === 'string' && (DEFAULT_TELEGRAM_ORDER_STATUSES as readonly string[]).includes(value)
}

export function resolveTelegramOrderMessagesConfig(
  raw: RingTelegramNotificationsConfig['orders'] | null | undefined,
): ResolvedTelegramOrderMessagesConfig {
  const statuses = Array.isArray(raw?.statuses)
    ? raw!.statuses!.filter(isTelegramOrderMessageStatus)
    : [...DEFAULT_TELEGRAM_ORDER_STATUSES]
  return { enabled: raw?.enabled === true, statuses }
}

export function getTelegramOrderMessagesConfig(): ResolvedTelegramOrderMessagesConfig {
  const features = getSystemConfigSnapshot().features as
    | { notifications?: { telegram?: RingTelegramNotificationsConfig } }
    | undefined
  return resolveTelegramOrderMessagesConfig(features?.notifications?.telegram?.orders)
}
