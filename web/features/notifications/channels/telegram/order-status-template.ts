/**
 * Buyer order status message (pure). Brand-free: every string comes from the
 * `telegram-mini-app.orderMessages` namespace in the buyer's locale.
 */
import {
  escapeTelegramHtml,
  fillTemplate,
  lookupBotCopy,
  webAppKeyboard,
  type BotCopyMessages,
} from '@/features/telegram-mini-app/lib/bot-copy'
import type { TelegramOrderMessageStatus } from '@/lib/ring-config-types'

export type OrderMessageItem = { name: string; quantity: number }

export type OrderStatusMessageInput = {
  orderId: string
  status: TelegramOrderMessageStatus
  locale: string
  /** Loaded `telegram-mini-app` namespace for `locale`. */
  messages: BotCopyMessages
  items: OrderMessageItem[]
  /** Fiat total in `currency`, or null when unknown. */
  total: number | null
  currency: string
  /** Native token equivalent, or null when the clone has no native rate. */
  native: { amount: number; symbol: string } | null
  trackingNumber?: string | null
  /** HTTPS Mini App URL for the order (web_app button). Null skips the button. */
  orderUrl: string | null
}

export type OrderStatusMessage = { text: string; replyMarkup?: unknown }

const MAX_LISTED_ITEMS = 3

function formatNumber(value: number, locale: string, maxFractionDigits: number): string {
  try {
    return new Intl.NumberFormat(locale, { maximumFractionDigits: maxFractionDigits }).format(value)
  } catch {
    return value.toFixed(Math.min(maxFractionDigits, 2))
  }
}

export function formatOrderTotal(
  total: number | null,
  currency: string,
  native: OrderStatusMessageInput['native'],
  locale: string,
): string | null {
  if (total === null || !Number.isFinite(total)) return null
  const fiat = `${formatNumber(total, locale, 2)} ${currency}`.trim()
  if (!native || !Number.isFinite(native.amount) || native.amount <= 0) return fiat
  return `${fiat} (${formatNumber(native.amount, locale, 4)} ${native.symbol})`
}

export function summarizeItems(
  items: OrderMessageItem[],
  messages: BotCopyMessages,
): string | null {
  const valid = items.filter((i) => i && typeof i.name === 'string' && i.name.trim())
  if (valid.length === 0) return null
  const listed = valid
    .slice(0, MAX_LISTED_ITEMS)
    .map((i) => `${i.name.trim()} × ${Math.max(1, Math.floor(Number(i.quantity) || 1))}`)
  const rest = valid.length - listed.length
  if (rest > 0) {
    const more = lookupBotCopy(messages, 'orderMessages.moreItems') ?? '+{count}'
    listed.push(fillTemplate(more, { count: String(rest) }))
  }
  return listed.join(', ')
}

export function buildOrderStatusMessage(input: OrderStatusMessageInput): OrderStatusMessage {
  const { messages } = input
  const t = (key: string, vars?: Record<string, string>) =>
    fillTemplate(lookupBotCopy(messages, `orderMessages.${key}`) ?? key, vars)
  const statusLabel = lookupBotCopy(messages, `orderStatus.${input.status}`) ?? input.status

  const lines: string[] = [
    `<b>${escapeTelegramHtml(t('title', { orderId: input.orderId }))}</b>`,
    escapeTelegramHtml(t(`status.${input.status}`)),
    escapeTelegramHtml(t('statusLine', { status: statusLabel })),
  ]
  const items = summarizeItems(input.items, messages)
  if (items) lines.push(escapeTelegramHtml(t('items', { items })))
  const total = formatOrderTotal(input.total, input.currency, input.native, input.locale)
  if (total) lines.push(escapeTelegramHtml(t('total', { total })))
  if (input.status === 'shipped' && input.trackingNumber) {
    lines.push(escapeTelegramHtml(t('tracking', { tracking: input.trackingNumber })))
  }
  lines.push('', escapeTelegramHtml(t('footer')))

  const replyMarkup = webAppKeyboard(t('button'), input.orderUrl)
  return replyMarkup ? { text: lines.join('\n'), replyMarkup } : { text: lines.join('\n') }
}
