/**
 * Campaign dispatcher: sends approved campaigns in batches. Idempotent via the delivery log
 * (<campaignId>:<channel>:<subscriberId>): a retried tick never sends the same message twice.
 * Run single-replica (k8s CronJob concurrencyPolicy Forbid); Telegram limits are per pod.
 */
import { isBulkSenderAllowed } from '../lib/channel-guard'
import { deliveryKey } from '../lib/delivery-key'
import { splitTelegramText } from '../lib/digest-template'
import { signNewsletterToken } from '../lib/newsletter-token'
import {
  UNSUBSCRIBE_URL_PLACEHOLDER,
  type CampaignLocaleContent,
  type NewsletterCampaign,
  type NewsletterChannel,
  type NewsletterDelivery,
  type NewsletterSubscriber,
} from '../types'
import type { NewsletterStore } from './newsletter-store'
import { buildUnsubscribeUrl } from './subscriber-service'

export const MAX_ATTEMPTS = 3

export interface DispatchDeps {
  store: NewsletterStore
  secret: string
  baseUrl: string
  excludedChannelIds: string[]
  sendEmail?: (channelId: string, m: { to: string; subject: string; html: string; text: string; listUnsubscribeUrl: string; deliveryId: string }) => Promise<{ messageId: string }>
  /** Resolves ok / unreachable (403) / error. */
  sendTelegram?: (chatId: string, html: string) => Promise<{ ok: boolean; unreachable?: boolean; error?: string; messageId?: string }>
  telegramEnabled: boolean
  now?: () => Date
}

export interface DispatchResult {
  campaigns: Array<{ id: string; sent: number; failed: number; skipped: number; done: boolean; error?: string }>
  budgetLeft: number
}

export function pickContent(c: NewsletterCampaign, locale: string): CampaignLocaleContent | null {
  return c.content?.[locale] ?? c.content?.[c.defaultLocale] ?? c.content?.en ?? Object.values(c.content ?? {})[0] ?? null
}

function channelsFor(c: NewsletterCampaign, s: NewsletterSubscriber, telegramEnabled: boolean): NewsletterChannel[] {
  const out: NewsletterChannel[] = []
  if ((c.channel === 'email' || c.channel === 'both') && s.email) out.push('email')
  if ((c.channel === 'telegram' || c.channel === 'both') && telegramEnabled && s.telegramId && s.telegramReachable !== false) out.push('telegram')
  return out
}

export async function dispatchCampaigns(deps: DispatchDeps, opts: { batchSize: number; campaignId?: string }): Promise<DispatchResult> {
  const now = deps.now ?? (() => new Date())
  const { store } = deps
  let budget = opts.batchSize
  const out: DispatchResult = { campaigns: [], budgetLeft: budget }
  const queue = opts.campaignId
    ? [await store.getCampaign(opts.campaignId)].filter((c): c is NewsletterCampaign => !!c && (c.status === 'approved' || c.status === 'sending'))
    : (await store.listCampaigns({ statuses: ['approved', 'sending'], limit: 20 })).sort((a, b) =>
        String(a.approvedAt ?? a.createdAt).localeCompare(String(b.approvedAt ?? b.createdAt)),
      )

  for (const campaign of queue) {
    if (budget <= 0) break
    if (campaign.scheduledAt && new Date(campaign.scheduledAt).getTime() > now().getTime()) continue
    const stats = { sent: 0, failed: 0, skipped: 0 }
    const entry: DispatchResult['campaigns'][number] = { id: campaign.id, ...stats, done: false }
    out.campaigns.push(entry)

    // Campaign-level channel guard (email AND telegram): an excluded sender never sends and the
    // campaign is cancelled so it does not loop on every tick.
    if (!isBulkSenderAllowed(campaign.senderChannelId, deps.excludedChannelIds)) {
      campaign.status = 'cancelled'
      campaign.lastError = 'Channel "' + String(campaign.senderChannelId ?? '') + '" is excluded from bulk newsletter sends'
      campaign.updatedAt = now().toISOString()
      await store.saveCampaign(campaign)
      entry.error = campaign.lastError
      continue
    }

    if (campaign.status === 'approved') {
      campaign.status = 'sending'
      campaign.startedAt = now().toISOString()
      campaign.updatedAt = now().toISOString()
      await store.saveCampaign(campaign)
    }

    const done = new Map<string, NewsletterDelivery>()
    for (const d of await store.listDeliveries(campaign.id)) done.set(d.id, d)
    const recipients = await store.querySubscribers({ status: 'active', listId: campaign.listId })
    let exhausted = false

    for (const sub of recipients) {
      for (const channel of channelsFor(campaign, sub, deps.telegramEnabled)) {
        const id = deliveryKey(campaign.id, channel, sub.id)
        const prev = done.get(id)
        if (prev && (prev.status === 'sent' || prev.status === 'skipped' || prev.attempts >= MAX_ATTEMPTS)) continue
        if (budget <= 0) { exhausted = true; break }
        budget--
        const content = pickContent(campaign, sub.locale)
        const attempts = (prev?.attempts ?? 0) + 1
        const base: NewsletterDelivery = { id, campaignId: campaign.id, subscriberId: sub.id, channel, status: 'failed', attempts, updatedAt: now().toISOString() }
        try {
          if (!content) throw new Error('campaign has no content')
          if (channel === 'email') {
            if (!deps.sendEmail) throw new Error('email sender unavailable')
            const token = signNewsletterToken({ subscriberId: sub.id, listId: campaign.listId, purpose: 'unsubscribe' }, deps.secret)
            const url = buildUnsubscribeUrl(deps.baseUrl, token, sub.locale)
            const r = await deps.sendEmail(campaign.senderChannelId, {
              to: sub.email as string,
              subject: content.subject,
              html: content.html.split(UNSUBSCRIBE_URL_PLACEHOLDER).join(url.replace(/&/g, '&amp;')),
              text: content.text.split(UNSUBSCRIBE_URL_PLACEHOLDER).join(url),
              listUnsubscribeUrl: url,
              deliveryId: id,
            })
            Object.assign(base, { status: 'sent', providerMessageId: r.messageId, sentAt: now().toISOString(), error: null })
          } else {
            if (!deps.sendTelegram) throw new Error('telegram sender unavailable')
            const text = content.telegramHtml || content.subject
            let last: { ok: boolean; unreachable?: boolean; error?: string; messageId?: string } = { ok: false }
            for (const part of splitTelegramText(text)) {
              last = await deps.sendTelegram(String(sub.telegramId), part)
              if (!last.ok) break
            }
            if (last.ok) Object.assign(base, { status: 'sent', providerMessageId: last.messageId ? String(last.messageId) : null, sentAt: now().toISOString(), error: null })
            else if (last.unreachable) {
              Object.assign(base, { status: 'skipped', error: 'telegram 403 (blocked)' })
              await store.saveSubscriber({ ...sub, telegramReachable: false, updatedAt: now().toISOString() })
            } else throw new Error(last.error || 'telegram send failed')
          }
        } catch (e) {
          base.status = 'failed'
          base.error = e instanceof Error ? e.message.slice(0, 300) : 'send failed'
          if (e instanceof Error && e.name === 'BulkSenderExcludedError') {
            campaign.lastError = e.message
            await store.saveDelivery(base)
            stats.failed++
            exhausted = true
            budget = 0
            break
          }
        }
        await store.saveDelivery(base)
        done.set(id, base)
        if (base.status === 'sent') stats.sent++
        else if (base.status === 'skipped') stats.skipped++
        else stats.failed++
      }
      if (exhausted) break
    }

    const prevStats = campaign.stats ?? { sent: 0, failed: 0, skipped: 0 }
    campaign.stats = { sent: prevStats.sent + stats.sent, failed: prevStats.failed + stats.failed, skipped: prevStats.skipped + stats.skipped }
    if (!exhausted && !campaign.lastError) {
      campaign.status = 'sent'
      campaign.completedAt = now().toISOString()
      entry.done = true
    }
    campaign.updatedAt = now().toISOString()
    await store.saveCampaign(campaign)
    Object.assign(entry, stats, campaign.lastError ? { error: campaign.lastError } : {})
  }
  out.budgetLeft = budget
  return out
}
