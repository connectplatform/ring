import 'server-only'

/**
 * Buyer Telegram message on order status change (paid, processing, shipped, completed, canceled).
 *
 * Flow (all off the request path; the status write never waits for it):
 *   emitOrderStatusChanged -> onOrderStatusChanged -> notifyOrderStatusTelegram
 *   1. ring-config `features.notifications.telegram.orders` enabled and lists the status
 *   2. a bot token exists (TELEGRAM_MINI_APP_BOT_TOKEN, else ADMIN_BOT_TOKEN)
 *   3. the buyer has a linked numeric Telegram id (users.communication.telegramId SSOT,
 *      else the id saved when they used the bot), has not opted out (/stop_orders) and is
 *      not marked unreachable
 *   4. claim (order, status) in `orders.telegramNotifications` inside a transaction:
 *      at most one message per (order, status), even across webhook retries and pods
 *   5. send through the throttled queue; 403 marks the buyer unreachable and stops
 *
 * No migration: the log is a JSON key on the order doc, prefs live in notification_preferences.
 */
import type { TelegramOrderMessageStatus } from '@/lib/ring-config-types'
import type { BotCopyMessages } from '@/features/telegram-mini-app/lib/bot-copy'
import type { TelegramOrderMessagesPref } from '@/features/telegram-mini-app/services/order-message-preferences'
import type { OrderStatusChangedEvent } from '@/features/store/lib/order-status-events'
import { buildStartParam, parseStartParam } from '@/features/telegram-mini-app/lib/start-param'
import { TG_MINI_APP_ORDERS_BASE } from '@/features/telegram-mini-app/lib/telegram-mini-app-paths'
import { miniAppUrl, resolveBotLocale } from '@/features/telegram-mini-app/services/public-bot'
import { isTelegramUnreachable, type TelegramSendOptions, type TelegramSendResult } from './bot-api'
import {
  isTelegramOrderMessageStatus,
  type ResolvedTelegramOrderMessagesConfig,
} from './order-status-config'
import { buildOrderStatusMessage, type OrderMessageItem } from './order-status-template'

export const ORDER_TELEGRAM_LOG_KEY = 'telegramNotifications'

export type OrderTelegramLogState = 'claimed' | 'sent' | 'unreachable' | 'failed'

export type OrderTelegramLogEntry = {
  state: OrderTelegramLogState
  at: string
  attempts?: number
  code?: number
  messageId?: number
}

export type OrderTelegramLog = Partial<Record<TelegramOrderMessageStatus, OrderTelegramLogEntry>>

type JsonRecord = Record<string, unknown>

export type OrderStatusNotifierDeps = {
  config: () => ResolvedTelegramOrderMessagesConfig
  botToken: () => string
  loadOrder: (orderId: string) => Promise<JsonRecord | null>
  loadUser: (userId: string) => Promise<JsonRecord | null>
  getPref: (userId: string) => Promise<TelegramOrderMessagesPref>
  markUnreachable: (userId: string, telegramId: string) => Promise<unknown>
  /** Atomically reserve (order, status). False when a message was already claimed. */
  claim: (orderId: string, status: TelegramOrderMessageStatus, at: string) => Promise<boolean>
  record: (orderId: string, status: TelegramOrderMessageStatus, entry: OrderTelegramLogEntry) => Promise<unknown>
  loadMessages: (locale: string) => Promise<BotCopyMessages>
  siteBaseUrl: () => string
  mainCurrency: () => string
  /** Native token equivalent of an amount in the main currency, or null without a rate. */
  nativeAmount: (amountInMain: number) => { amount: number; symbol: string } | null
  trackingNumbers: (order: JsonRecord) => string[]
  send: (
    token: string,
    chatId: string,
    text: string,
    options: TelegramSendOptions,
  ) => Promise<TelegramSendResult & { attempts?: number }>
  now?: () => string
}

export type NotifyOutcome =
  | { result: 'sent'; messageId?: number }
  | { result: 'skipped'; reason: string }
  | { result: 'unreachable' }
  | { result: 'failed'; code: number }

/** Linked numeric Telegram id: communication.telegramId (SSOT), legacy top-level, then bot pref. */
export function resolveLinkedTelegramId(user: JsonRecord | null, pref?: TelegramOrderMessagesPref | null): string | null {
  const comm = (user?.communication ?? null) as { telegramId?: unknown } | null
  const candidates = [comm?.telegramId, user?.telegramId, pref?.telegramId]
  for (const c of candidates) {
    const id = typeof c === 'number' ? String(c) : typeof c === 'string' ? c.trim() : ''
    if (/^\d{1,20}$/.test(id)) return id
  }
  return null
}

export function readOrderTelegramLog(order: JsonRecord | null | undefined): OrderTelegramLog {
  const raw = order?.[ORDER_TELEGRAM_LOG_KEY]
  return raw && typeof raw === 'object' && !Array.isArray(raw) ? { ...(raw as OrderTelegramLog) } : {}
}

function orderItems(order: JsonRecord): OrderMessageItem[] {
  const items = Array.isArray(order.items) ? (order.items as JsonRecord[]) : []
  return items.map((i) => ({
    name: String(i?.name ?? (i?.product as JsonRecord | undefined)?.name ?? ''),
    quantity: Number(i?.quantity ?? 1),
  }))
}

function orderDeepLinkPath(orderId: string): string {
  try {
    return parseStartParam(buildStartParam({ kind: 'order', value: orderId })).href
  } catch {
    return TG_MINI_APP_ORDERS_BASE
  }
}

export async function notifyOrderStatusTelegram(
  orderId: string,
  status: string,
  deps: OrderStatusNotifierDeps,
): Promise<NotifyOutcome> {
  if (!isTelegramOrderMessageStatus(status)) return { result: 'skipped', reason: 'status' }
  const config = deps.config()
  if (!config.enabled) return { result: 'skipped', reason: 'disabled' }
  if (!config.statuses.includes(status)) return { result: 'skipped', reason: 'status-off' }
  const token = deps.botToken()
  if (!token) return { result: 'skipped', reason: 'no-token' }

  const order = await deps.loadOrder(orderId)
  if (!order) return { result: 'skipped', reason: 'no-order' }
  const userId = typeof order.userId === 'string' ? order.userId : ''
  if (!userId) return { result: 'skipped', reason: 'no-buyer' }
  if (readOrderTelegramLog(order)[status]) return { result: 'skipped', reason: 'duplicate' }

  const [user, pref] = await Promise.all([deps.loadUser(userId), deps.getPref(userId)])
  const telegramId = resolveLinkedTelegramId(user, pref)
  if (!telegramId) return { result: 'skipped', reason: 'not-linked' }
  if (pref.optedOut) return { result: 'skipped', reason: 'opted-out' }
  if (!pref.reachable) return { result: 'skipped', reason: 'unreachable' }

  const now = deps.now ?? (() => new Date().toISOString())
  if (!(await deps.claim(orderId, status, now()))) return { result: 'skipped', reason: 'duplicate' }

  const locale = resolveBotLocale(user, undefined)
  const messages = await deps.loadMessages(locale).catch(() => ({}) as BotCopyMessages)
  const currency = typeof order.currency === 'string' && order.currency ? order.currency : deps.mainCurrency()
  const total = typeof order.total === 'number' ? order.total : null
  const native = total !== null && currency === deps.mainCurrency() ? deps.nativeAmount(total) : null
  const tracking = status === 'shipped' ? deps.trackingNumbers(order).join(', ') : ''
  const message = buildOrderStatusMessage({
    orderId,
    status,
    locale,
    messages,
    items: orderItems(order),
    total,
    currency,
    native,
    trackingNumber: tracking || null,
    orderUrl: miniAppUrl(deps.siteBaseUrl(), locale as Parameters<typeof miniAppUrl>[1], orderDeepLinkPath(orderId)),
  })

  const sent = await deps.send(token, telegramId, message.text, {
    parse_mode: 'HTML',
    disable_web_page_preview: true,
    ...(message.replyMarkup ? { reply_markup: message.replyMarkup } : {}),
  })

  if (sent.ok) {
    await deps.record(orderId, status, { state: 'sent', at: now(), attempts: sent.attempts, messageId: sent.messageId })
    return { result: 'sent', messageId: sent.messageId }
  }
  if (isTelegramUnreachable(sent)) {
    await deps.markUnreachable(userId, telegramId).catch(() => undefined)
    await deps.record(orderId, status, { state: 'unreachable', at: now(), attempts: sent.attempts, code: 403 })
    return { result: 'unreachable' }
  }
  const code = sent.code ?? 0
  await deps.record(orderId, status, { state: 'failed', at: now(), attempts: sent.attempts, code })
  console.warn('[telegram order messages] send failed', { orderId, status, code })
  return { result: 'failed', code }
}

/** Production wiring (lazy imports keep the store write path light). */
export async function createDefaultOrderStatusNotifierDeps(): Promise<OrderStatusNotifierDeps> {
  const [{ db }, prefs, i18n, ringConfig, fx, ledger, config, botApi, queueMod] = await Promise.all([
    import('@/lib/database'),
    import('@/features/telegram-mini-app/services/order-message-preferences'),
    import('@/lib/i18n'),
    import('@/lib/ring-config-core'),
    import('@/lib/fx/convert-with-rates'),
    import('@/features/store/services/fulfillment-ledger'),
    import('./order-status-config'),
    import('./bot-api'),
    import('./send-queue'),
  ])
  const queue = queueMod.getSharedTelegramSendQueue()

  const writeLog = async (
    orderId: string,
    mutate: (log: OrderTelegramLog) => OrderTelegramLog | null,
  ): Promise<boolean> =>
    db().transaction(async (txn) => {
      const fresh = await txn.read('orders', orderId)
      if (!fresh) return false
      const next = mutate(readOrderTelegramLog((fresh.data || {}) as JsonRecord))
      if (!next) return false
      await txn.update('orders', orderId, { [ORDER_TELEGRAM_LOG_KEY]: next })
      return true
    })

  return {
    config: () => config.getTelegramOrderMessagesConfig(),
    botToken: () => botApi.getNotificationBotToken(),
    loadOrder: async (orderId) => {
      const res = await db().findDocById<JsonRecord & { id: string }>('orders', orderId)
      return res.success && res.data ? (res.data as JsonRecord) : null
    },
    loadUser: async (userId) => {
      const res = await db().readDoc<JsonRecord & { id: string }>('users', userId)
      return res.success && res.data ? (res.data as JsonRecord) : null
    },
    getPref: (userId) => prefs.getTelegramOrderMessagesPref(userId),
    markUnreachable: (userId, telegramId) =>
      prefs.updateTelegramOrderMessagesPref(userId, telegramId, { reachable: false }),
    claim: (orderId, status, at) =>
      writeLog(orderId, (log) => (log[status] ? null : { ...log, [status]: { state: 'claimed', at } })),
    record: (orderId, status, entry) => writeLog(orderId, (log) => ({ ...log, [status]: entry })),
    loadMessages: async (locale) =>
      i18n.getMessageSection(
        await i18n.buildMessages(locale as Parameters<typeof i18n.buildMessages>[0], 'telegram-mini-app'),
        'telegram-mini-app',
      ),
    siteBaseUrl: () => ringConfig.getSiteBaseUrl(),
    mainCurrency: () => ringConfig.getMainCurrencySymbol(),
    nativeAmount: (amountInMain) => {
      const symbol = ringConfig.getNativeTokenSymbol()
      const rates = ringConfig.getExchangeRates()
      const rate = rates[symbol]
      if (typeof rate !== 'number' || !Number.isFinite(rate) || rate <= 0) return null
      const amount = fx.convertFromMainWithRates(
        amountInMain,
        symbol,
        rates,
        ringConfig.getMainCurrencySymbol(),
        symbol,
      )
      return Number.isFinite(amount) && amount > 0 ? { amount, symbol } : null
    },
    trackingNumbers: (order) =>
      ledger
        .readOrderShipments(order)
        .map((s) => s.number)
        .filter((n): n is string => typeof n === 'string' && n.length > 0),
    send: (token, chatId, text, options) =>
      queue.enqueue(chatId, () => botApi.telegramSendMessage(token, chatId, text, options)),
  }
}

type DepsFactory = () => Promise<OrderStatusNotifierDeps>
let depsFactory: DepsFactory = createDefaultOrderStatusNotifierDeps

/** Test seam. Pass null to restore production wiring. */
export function setOrderStatusNotifierDepsFactory(factory: DepsFactory | null): void {
  depsFactory = factory ?? createDefaultOrderStatusNotifierDeps
}

/** order-status-events listener. Cheap exit before loading deps for non-buyer statuses. */
export async function onOrderStatusChanged(event: OrderStatusChangedEvent): Promise<NotifyOutcome> {
  if (!isTelegramOrderMessageStatus(event.to)) return { result: 'skipped', reason: 'status' }
  const deps = await depsFactory()
  return notifyOrderStatusTelegram(event.orderId, event.to, deps)
}
