import 'server-only'

/**
 * Order status message opt-out for the Telegram bot (no migration).
 * Stored in the existing `notification_preferences` JSONB doc (id = userId)
 * under the top-level key `telegramOrderMessages`. Default: opted in once the
 * user has started the bot. The order status notifier
 * (features/notifications/channels/telegram/order-status-notifier.ts) reads it, and the
 * webhook `my_chat_member` handler flips `reachable`.
 */
import { db } from '@/lib/database'

export const ORDER_MESSAGES_PREF_KEY = 'telegramOrderMessages'

export type TelegramOrderMessagesPref = {
  optedOut: boolean
  /** The user sent a command to the bot, so Telegram lets the bot message them. */
  botStarted: boolean
  /** False after Telegram answers 403 (blocked or never started) or the user blocks the bot. */
  reachable: boolean
  telegramId: string
  updatedAt: string
}

type PrefsDoc = Record<string, unknown> & { [ORDER_MESSAGES_PREF_KEY]?: Partial<TelegramOrderMessagesPref> }

function normalize(raw: Partial<TelegramOrderMessagesPref> | undefined, telegramId = ''): TelegramOrderMessagesPref {
  return {
    optedOut: raw?.optedOut === true,
    botStarted: raw?.botStarted === true,
    reachable: raw?.reachable !== false,
    telegramId: typeof raw?.telegramId === 'string' && raw.telegramId ? raw.telegramId : telegramId,
    updatedAt: typeof raw?.updatedAt === 'string' ? raw.updatedAt : '',
  }
}

export async function getTelegramOrderMessagesPref(userId: string): Promise<TelegramOrderMessagesPref> {
  const res = await db().readDoc<PrefsDoc>('notification_preferences', userId)
  return normalize(res.success && res.data ? res.data[ORDER_MESSAGES_PREF_KEY] : undefined)
}

/**
 * Merge a patch into `telegramOrderMessages`. Creates the prefs doc when missing.
 * Other notification preference keys are left untouched (top-level JSONB merge).
 */
export async function updateTelegramOrderMessagesPref(
  userId: string,
  telegramId: string,
  patch: Partial<Pick<TelegramOrderMessagesPref, 'optedOut' | 'botStarted' | 'reachable'>>,
): Promise<TelegramOrderMessagesPref> {
  const read = await db().readDoc<PrefsDoc>('notification_preferences', userId)
  const exists = Boolean(read.success && read.data)
  const current = normalize(exists ? read.data![ORDER_MESSAGES_PREF_KEY] : undefined, telegramId)
  const next: TelegramOrderMessagesPref = {
    ...current,
    ...patch,
    telegramId,
    updatedAt: new Date().toISOString(),
  }
  const payload = { [ORDER_MESSAGES_PREF_KEY]: next }
  const write = exists
    ? await db().updateDoc('notification_preferences', userId, payload)
    : await db().createDoc('notification_preferences', payload, { id: userId })
  if (!write.success) {
    throw write.error ?? new Error('Failed to save Telegram order message preference')
  }
  return next
}
