import 'server-only'
/**
 * Production wiring for routes and the bot: store, secret, base URL, senders.
 */
import { getPlatformIdentity, getSiteBaseUrl, getEnabledLocales } from '@/lib/ring-config-core'
import { getNewsletterConfig } from '../lib/newsletter-runtime-config'
import { getNewsletterTokenSecret } from '../lib/newsletter-secret'
import { getNewsletterStore } from './newsletter-store'
import { createDefaultBulkMailer } from './bulk-mailer'
import { dispatchCampaigns, type DispatchResult } from './dispatcher'
import { buildWeeklyDigestCampaign, type WeeklyDigestResult } from './campaign-service'
import { getPublishedNewsSince } from './news-digest-source'

export function newsletterContext() {
  const config = getNewsletterConfig()
  return {
    config,
    store: getNewsletterStore(),
    secret: getNewsletterTokenSecret() ?? '',
    baseUrl: getSiteBaseUrl(),
    siteName: getPlatformIdentity().name,
  }
}

export async function runNewsletterDispatch(opts: { campaignId?: string } = {}): Promise<DispatchResult> {
  const ctx = newsletterContext()
  if (!ctx.secret) throw new Error('newsletter token secret unavailable (AUTH_SECRET or NEWSLETTER_TOKEN_SECRET)')
  const mailer = await createDefaultBulkMailer({
    excludedChannelIds: ctx.config.excludedChannelIds,
    emailsPerSecond: ctx.config.throttle.emailsPerSecond,
  })
  const [{ getNotificationBotToken, telegramSendMessage, isTelegramUnreachable }, { createTelegramSendQueue }] = await Promise.all([
    import('@/features/notifications/channels/telegram/bot-api'),
    import('@/features/notifications/channels/telegram/send-queue'),
  ])
  const token = getNotificationBotToken()
  const queue = createTelegramSendQueue()
  try {
    return await dispatchCampaigns(
      {
        store: ctx.store,
        secret: ctx.secret,
        baseUrl: ctx.baseUrl,
        excludedChannelIds: ctx.config.excludedChannelIds,
        telegramEnabled: ctx.config.telegram.enabled && !!token,
        sendEmail: (channelId, m) => mailer.send(channelId, m),
        sendTelegram: async (chatId, html) => {
          const r = await queue.enqueue(chatId, () =>
            telegramSendMessage(token, chatId, html, { parse_mode: 'HTML', disable_web_page_preview: true }),
          )
          return { ok: r.ok, unreachable: isTelegramUnreachable(r), error: r.description, messageId: r.messageId ? String(r.messageId) : undefined }
        },
      },
      { batchSize: ctx.config.throttle.batchSize, campaignId: opts.campaignId },
    )
  } finally {
    mailer.close()
  }
}

export async function runWeeklyDigestBuild(now = new Date()): Promise<WeeklyDigestResult> {
  const ctx = newsletterContext()
  let locales: string[] = ['en']
  try {
    locales = getEnabledLocales()
  } catch {
    /* default en */
  }
  return buildWeeklyDigestCampaign({
    store: ctx.store,
    config: ctx.config,
    locales,
    baseUrl: ctx.baseUrl,
    siteName: ctx.siteName,
    fetchArticles: getPublishedNewsSince,
    now,
  })
}
