import 'server-only'
/**
 * /news, /stop_news and /start news[_<list>] for the public bot. Returns the reply text (plain,
 * the caller escapes it) or null when the newsletter or its Telegram channel is off.
 */
import { getNewsletterConfig } from '../lib/newsletter-runtime-config'
import { getNewsletterCopy } from '../lib/newsletter-copy'
import { getNewsletterStore } from './newsletter-store'
import { ensureDefaultLists } from './list-service'
import { subscribeTelegram, unsubscribeTelegram } from './subscriber-service'

export async function handleNewsletterTelegramCommand(input: {
  action: 'subscribe' | 'unsubscribe'
  telegramId: string
  userId?: string | null
  locale: string
  listSlug?: string
}): Promise<string | null> {
  const config = getNewsletterConfig()
  if (!config.enabled || !config.telegram.enabled) return null
  const copy = getNewsletterCopy(input.locale)
  const store = getNewsletterStore()
  try {
    if (input.action === 'unsubscribe') {
      return (await unsubscribeTelegram(store, input.telegramId)) ? copy.bot.stopNews.done : copy.bot.stopNews.notSubscribed
    }
    await ensureDefaultLists(store)
    const r = await subscribeTelegram(store, {
      telegramId: input.telegramId,
      listSlug: input.listSlug || config.weeklyDigest.listSlug,
      locale: input.locale,
      userId: input.userId ?? null,
    })
    return r.already ? copy.bot.news.already : copy.bot.news.subscribed
  } catch (e) {
    console.error('[newsletter bot] command failed', e instanceof Error ? e.message : e)
    return copy.bot.news.error
  }
}
