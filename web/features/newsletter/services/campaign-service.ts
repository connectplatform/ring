/**
 * Campaigns: weekly /news digest builder, admin-authored monthly/custom campaigns, approve/cancel.
 */
import { assertBulkSenderAllowed } from '../lib/channel-guard'
import { buildWeeklyDigestContent, renderPlainCampaign, type DigestArticle } from '../lib/digest-template'
import type { ResolvedNewsletterConfig } from '../lib/newsletter-config'
import type { CampaignChannel, CampaignLocaleContent, CampaignType, NewsletterCampaign } from '../types'
import type { NewsletterStore } from './newsletter-store'
import { ensureDefaultLists, getListBySlug } from './list-service'

export function weeklyDigestCampaignId(now: Date): string {
  return 'weekly-news-' + now.toISOString().slice(0, 10)
}

export interface WeeklyDigestDeps {
  store: NewsletterStore
  config: ResolvedNewsletterConfig
  locales: string[]
  baseUrl: string
  siteName: string
  fetchArticles: (opts: { since: Date; until: Date; locale: string; limit: number }) => Promise<DigestArticle[]>
  now?: Date
}

export type WeeklyDigestResult =
  | { status: 'disabled' | 'no_articles' }
  | { status: 'exists' | 'created'; campaign: NewsletterCampaign }

/** Idempotent per UTC day: a second run the same day returns the existing campaign. */
export async function buildWeeklyDigestCampaign(deps: WeeklyDigestDeps): Promise<WeeklyDigestResult> {
  const { config, store } = deps
  if (!config.enabled || !config.weeklyDigest.enabled) return { status: 'disabled' }
  const now = deps.now ?? new Date()
  const id = weeklyDigestCampaignId(now)
  const existing = await store.getCampaign(id)
  if (existing) return { status: 'exists', campaign: existing }

  await ensureDefaultLists(store, now)
  const list = await getListBySlug(store, config.weeklyDigest.listSlug)
  if (!list) throw new Error('weekly digest list missing: ' + config.weeklyDigest.listSlug)
  const sender = list.senderChannelId || config.senderChannelId
  assertBulkSenderAllowed(sender, config.excludedChannelIds)

  const since = new Date(now.getTime() - config.weeklyDigest.lookbackDays * 86400000)
  const content: Record<string, CampaignLocaleContent> = {}
  let articleCount = 0
  for (const locale of deps.locales) {
    const articles = await deps.fetchArticles({ since, until: now, locale, limit: config.weeklyDigest.maxArticles })
    if (articles.length === 0) continue
    articleCount = Math.max(articleCount, articles.length)
    content[locale] = buildWeeklyDigestContent({
      articles,
      locale,
      baseUrl: deps.baseUrl,
      siteName: deps.siteName,
      periodEnd: now,
      lookbackDays: config.weeklyDigest.lookbackDays,
    })
  }
  if (articleCount === 0) return { status: 'no_articles' }

  const iso = now.toISOString()
  const auto = config.weeklyDigest.autoSend
  const campaign: NewsletterCampaign = {
    id,
    type: 'weekly_news',
    listId: list.id,
    channel: config.telegram.enabled ? 'both' : 'email',
    senderChannelId: sender,
    defaultLocale: content.en ? 'en' : Object.keys(content)[0],
    content,
    status: auto ? 'approved' : 'draft',
    periodStart: since.toISOString(),
    periodEnd: iso,
    articleCount,
    approvedBy: auto ? 'system:weekly-digest' : null,
    approvedAt: auto ? iso : null,
    scheduledAt: null,
    createdBy: 'system:weekly-digest',
    stats: { sent: 0, failed: 0, skipped: 0 },
    createdAt: iso,
    updatedAt: iso,
  }
  return { status: 'created', campaign: await store.saveCampaign(campaign) }
}

export interface CreateCampaignInput {
  type: Exclude<CampaignType, 'weekly_news'>
  listSlug: string
  channel: CampaignChannel
  /** Per locale: subject + plain text body (blank line = paragraph). */
  bodies: Record<string, { subject: string; body: string }>
  createdBy: string
  scheduledAt?: string | null
}

export async function createCampaign(
  store: NewsletterStore,
  config: ResolvedNewsletterConfig,
  input: CreateCampaignInput,
  ctx: { siteName: string; now?: Date },
): Promise<NewsletterCampaign> {
  const list = await getListBySlug(store, input.listSlug)
  if (!list) throw new Error('unknown list')
  const sender = list.senderChannelId || config.senderChannelId
  assertBulkSenderAllowed(sender, config.excludedChannelIds)
  const content: Record<string, CampaignLocaleContent> = {}
  for (const [locale, b] of Object.entries(input.bodies ?? {})) {
    if (!b?.subject?.trim() || !b?.body?.trim()) continue
    content[locale] = renderPlainCampaign({ subject: b.subject.trim().slice(0, 200), body: b.body, locale, siteName: ctx.siteName })
  }
  if (Object.keys(content).length === 0) throw new Error('campaign needs a subject and body in at least one locale')
  const now = (ctx.now ?? new Date()).toISOString()
  const rand = Math.random().toString(36).slice(2, 8)
  return store.saveCampaign({
    id: input.type + '-' + now.slice(0, 10) + '-' + rand,
    type: input.type,
    listId: list.id,
    channel: input.channel,
    senderChannelId: sender,
    defaultLocale: content.en ? 'en' : Object.keys(content)[0],
    content,
    status: 'draft',
    scheduledAt: input.scheduledAt ?? null,
    createdBy: input.createdBy,
    stats: { sent: 0, failed: 0, skipped: 0 },
    createdAt: now,
    updatedAt: now,
  })
}

export async function setCampaignStatus(
  store: NewsletterStore,
  id: string,
  action: 'approve' | 'cancel',
  by: string,
  now = new Date(),
  opts: { excludedChannelIds?: string[] } = {},
): Promise<NewsletterCampaign> {
  const c = await store.getCampaign(id)
  if (!c) throw new Error('campaign not found')
  if (action === 'approve') {
    if (c.status !== 'draft') throw new Error('only draft campaigns can be approved')
    // Defense in depth: config may have changed since the draft was created.
    assertBulkSenderAllowed(c.senderChannelId, opts.excludedChannelIds ?? [])
    c.status = 'approved'
    c.approvedBy = by
    c.approvedAt = now.toISOString()
  } else {
    if (c.status === 'sent' || c.status === 'cancelled') throw new Error('campaign already finished')
    c.status = 'cancelled'
  }
  c.updatedAt = now.toISOString()
  return store.saveCampaign(c)
}
