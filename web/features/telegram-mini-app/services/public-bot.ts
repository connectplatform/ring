import 'server-only'

/**
 * Generic public bot commands for the shared admin bot webhook
 * (`/api/telegram/admin-bot/webhook`). Runs BEFORE the PALADIN whitelist drop so any
 * Telegram user gets a reply; admin commands stay whitelist-only.
 *
 * Commands (private chats only): /start [payload], /orders, /stop_orders, /start_orders, /help,
 * /news and /stop_news (newsletter digest; only when newsletter.telegram is enabled).
 * '/start news' or '/start news_<listSlug>' is the newsletter subscribe deep link.
 * `/start <payload>` accepts the same grammar as Mini App `startapp` (lib/start-param.ts).
 * Replies carry an inline `web_app` button to `${siteBaseUrl}/${locale}/tg-mini-app...`.
 * Identity: numeric Telegram `from.id` mapped through `findUserByTelegramId` (UID SSOT).
 * Never trusts usernames or client-sent ids. No Telegram Stars here.
 */
import { DEFAULT_LOCALE, isValidLocale, localeFromTelegramLanguageCode, type Locale } from '@/lib/locale-config'
import { parseStartParam } from '../lib/start-param'
import { escapeTelegramHtml, fillTemplate, lookupBotCopy as lookup, webAppKeyboard } from '../lib/bot-copy'
import { TG_MINI_APP_ORDERS_BASE } from '../lib/telegram-mini-app-paths'

export const PUBLIC_BOT_COMMANDS = ['start', 'orders', 'stop_orders', 'start_orders', 'help', 'news', 'stop_news'] as const
export type PublicBotCommand = (typeof PUBLIC_BOT_COMMANDS)[number]

export type ParsedPublicBotCommand = { command: PublicBotCommand; payload: string }

export type PublicBotMessage = {
  message_id?: number
  from?: { id: number; language_code?: string; is_bot?: boolean }
  chat: { id: number; type: string }
  text?: string
}

type JsonRecord = Record<string, unknown>

export type PublicBotOrder = { id: string; status?: string; total?: number }

export type PublicBotDeps = {
  sendMessage: (
    chatId: string,
    text: string,
    options?: { parse_mode?: 'HTML'; reply_markup?: unknown; disable_web_page_preview?: boolean },
  ) => Promise<unknown>
  findUserByTelegramId: (telegramId: string) => Promise<(JsonRecord & { id: string }) | null>
  listRecentOrders: (userId: string, limit: number) => Promise<PublicBotOrder[]>
  setOrderMessagesOptOut: (userId: string, telegramId: string, optedOut: boolean) => Promise<unknown>
  markBotStarted: (userId: string, telegramId: string) => Promise<unknown>
  loadMessages: (locale: Locale) => Promise<JsonRecord>
  siteBaseUrl: () => string
  siteName: () => string
  /**
   * Newsletter digest subscribe/unsubscribe. Returns the plain reply text, or null when the
   * newsletter Telegram channel is off (the command then falls through as not public).
   */
  newsletterCommand?: (input: {
    action: 'subscribe' | 'unsubscribe'
    telegramId: string
    userId?: string | null
    locale: Locale
    listSlug?: string
  }) => Promise<string | null>
  currencySymbol: () => string
  now?: () => number
}

/**
 * Parse `/cmd`, `/cmd@BotName` and `/start <payload>`. Returns null for anything that is
 * not one of the public commands, or when `@BotName` names a different bot.
 */
export function parsePublicBotCommand(
  text: string | undefined | null,
  botUsername?: string | null,
): ParsedPublicBotCommand | null {
  const raw = String(text ?? '').trim()
  if (!raw.startsWith('/')) return null
  const [head, ...rest] = raw.split(/\s+/)
  const match = /^\/([A-Za-z_]+)(?:@([A-Za-z0-9_]+))?$/.exec(head)
  if (!match) return null
  const command = match[1].toLowerCase()
  const mention = match[2]
  if (mention && botUsername && mention.toLowerCase() !== botUsername.replace(/^@/, '').toLowerCase()) {
    return null
  }
  if (!(PUBLIC_BOT_COMMANDS as readonly string[]).includes(command)) return null
  return { command: command as PublicBotCommand, payload: rest[0] ?? '' }
}

export { escapeTelegramHtml, fillTemplate }

/** Stored user language (settings.language) when valid, else Telegram language_code, else default. */
export function resolveBotLocale(
  user: JsonRecord | null,
  languageCode: string | undefined,
): Locale {
  const settings = (user?.settings ?? null) as { language?: unknown } | null
  const stored = typeof settings?.language === 'string' ? settings.language : ''
  if (stored && isValidLocale(stored)) return stored
  return localeFromTelegramLanguageCode(languageCode) ?? DEFAULT_LOCALE
}

export function miniAppUrl(base: string, locale: Locale, href: string): string {
  return `${base.replace(/\/$/, '')}/${locale}${href}`
}

const lastCommandAt = new Map<string, number>()
const MIN_INTERVAL_MS = 1000
const MAX_TRACKED_CHATS = 5000

/** Per-chat flood guard (Bot API: about 1 msg/s per chat). True when the command may run. */
export function allowPublicCommand(chatId: string, now: number): boolean {
  const last = lastCommandAt.get(chatId)
  if (last !== undefined && now - last < MIN_INTERVAL_MS) return false
  if (lastCommandAt.size >= MAX_TRACKED_CHATS) lastCommandAt.clear()
  lastCommandAt.set(chatId, now)
  return true
}

export function resetPublicBotRateLimit(): void {
  lastCommandAt.clear()
}

/**
 * Handle one public command. Returns true when a reply was attempted (or deliberately
 * throttled), so the webhook stops before the whitelist path.
 */
export async function handlePublicBotCommand(
  message: PublicBotMessage,
  parsed: ParsedPublicBotCommand,
  deps: PublicBotDeps,
): Promise<boolean> {
  const from = message.from
  if (!from || from.is_bot || message.chat.type !== 'private') return false
  const chatId = String(message.chat.id)
  const telegramId = String(from.id)
  if (!allowPublicCommand(chatId, (deps.now ?? Date.now)())) return true

  const user = await deps.findUserByTelegramId(telegramId).catch(() => null)
  const locale = resolveBotLocale(user, from.language_code)
  const messages = await deps.loadMessages(locale).catch(() => ({}) as JsonRecord)
  const t = (key: string, vars?: Record<string, string>) =>
    fillTemplate(lookup(messages, key) ?? key, vars)
  const base = deps.siteBaseUrl()
  const homeUrl = miniAppUrl(base, locale, parseStartParam('').href)

  const send = (text: string, keyboard?: unknown) =>
    deps.sendMessage(chatId, text, {
      parse_mode: 'HTML',
      disable_web_page_preview: true,
      ...(keyboard ? { reply_markup: keyboard } : {}),
    })

  try {
    if (user?.id) await deps.markBotStarted(user.id, telegramId).catch(() => undefined)

    switch (parsed.command) {
      case 'start': {
        const newsDeepLink = /^news(?:_([a-z0-9-]{1,64}))?$/.exec(parsed.payload || '')
        if (newsDeepLink && deps.newsletterCommand) {
          const reply = await deps.newsletterCommand({
            action: 'subscribe',
            telegramId,
            userId: user?.id ?? null,
            locale,
            listSlug: newsDeepLink[1],
          })
          if (reply) {
            await send(escapeTelegramHtml(reply))
            return true
          }
        }
        const target = parseStartParam(parsed.payload)
        const url = miniAppUrl(base, locale, target.href)
        await send(
          t('bot.start.greeting', { siteName: escapeTelegramHtml(deps.siteName()) }),
          webAppKeyboard(t('bot.start.button'), url),
        )
        return true
      }
      case 'help': {
        await send(escapeTelegramHtml(t('bot.help.text')), webAppKeyboard(t('bot.start.button'), homeUrl))
        return true
      }
      case 'orders': {
        const ordersUrl = miniAppUrl(base, locale, TG_MINI_APP_ORDERS_BASE)
        const keyboard = webAppKeyboard(t('bot.orders.button'), ordersUrl)
        if (!user?.id) {
          await send(escapeTelegramHtml(t('bot.orders.notLinked')), keyboard)
          return true
        }
        const orders = await deps.listRecentOrders(user.id, 3)
        if (orders.length === 0) {
          await send(escapeTelegramHtml(t('bot.orders.empty')), keyboard)
          return true
        }
        const currency = deps.currencySymbol()
        const lines = orders.map((o) => {
          const statusKey = o.status || 'new'
          const statusLabel = lookup(messages, `orderStatus.${statusKey}`) ?? statusKey
          const total = typeof o.total === 'number' ? `${o.total.toFixed(2)} ${currency}` : '-'
          return escapeTelegramHtml(t('bot.orders.line', { id: o.id, status: statusLabel, total }))
        })
        await send([escapeTelegramHtml(t('bot.orders.title')), ...lines].join('\n'), keyboard)
        return true
      }
      case 'stop_orders':
      case 'start_orders': {
        const key = parsed.command === 'stop_orders' ? 'stopOrders' : 'startOrders'
        if (!user?.id) {
          await send(escapeTelegramHtml(t(`bot.${key}.notLinked`)), webAppKeyboard(t('bot.start.button'), homeUrl))
          return true
        }
        await deps.setOrderMessagesOptOut(user.id, telegramId, parsed.command === 'stop_orders')
        await send(escapeTelegramHtml(t(`bot.${key}.done`)))
        return true
      }
      case 'news':
      case 'stop_news': {
        if (!deps.newsletterCommand) return false
        const reply = await deps.newsletterCommand({
          action: parsed.command === 'news' ? 'subscribe' : 'unsubscribe',
          telegramId,
          userId: user?.id ?? null,
          locale,
        })
        if (!reply) return false
        await send(escapeTelegramHtml(reply))
        return true
      }
      default:
        return false
    }
  } catch (error) {
    console.error('[public bot] command failed', {
      command: parsed.command,
      error: error instanceof Error ? error.message : String(error),
    })
    await send(escapeTelegramHtml(t('bot.error'))).catch(() => undefined)
    return true
  }
}

/** Production wiring (lazy imports keep the webhook cold path light and tests mockable). */
export async function createDefaultPublicBotDeps(): Promise<PublicBotDeps> {
  const [{ sendMessage }, userResolve, { StoreOrdersService }, prefs, i18n, ringConfig] = await Promise.all([
    import('@/lib/telegram/admin-bot/bot-config'),
    import('@/features/auth/services/user-resolve'),
    import('@/features/store/services/orders-service'),
    import('./order-message-preferences'),
    import('@/lib/i18n'),
    import('@/lib/ring-config-core'),
  ])
  return {
    sendMessage: (chatId, text, options) => sendMessage(chatId, text, options),
    findUserByTelegramId: async (telegramId) => {
      const found = await userResolve.findUserByTelegramId(telegramId)
      return found ? userResolve.resolveCanonicalUserAfterTelegramMerge(found) : null
    },
    listRecentOrders: async (userId, limit) => {
      const { items } = await StoreOrdersService.listOrdersForUser(userId, { limit })
      return items.map((o) => ({
        id: String(o.id),
        status: typeof o.status === 'string' ? o.status : undefined,
        total: typeof o.total === 'number' ? o.total : undefined,
      }))
    },
    setOrderMessagesOptOut: (userId, telegramId, optedOut) =>
      prefs.updateTelegramOrderMessagesPref(userId, telegramId, { optedOut, botStarted: true, reachable: true }),
    markBotStarted: async (userId, telegramId) => {
      const current = await prefs.getTelegramOrderMessagesPref(userId)
      if (current.botStarted && current.reachable && current.telegramId === telegramId) return
      await prefs.updateTelegramOrderMessagesPref(userId, telegramId, { botStarted: true, reachable: true })
    },
    loadMessages: async (locale) =>
      i18n.getMessageSection(await i18n.buildMessages(locale, 'telegram-mini-app'), 'telegram-mini-app'),
    siteBaseUrl: () => ringConfig.getSiteBaseUrl(),
    siteName: () => ringConfig.getPlatformIdentity().name,
    currencySymbol: () => ringConfig.getMainCurrencySymbol(),
    newsletterCommand: async (input) => {
      const { handleNewsletterTelegramCommand } = await import('@/features/newsletter/services/telegram-commands')
      return handleNewsletterTelegramCommand(input)
    },
  }
}
