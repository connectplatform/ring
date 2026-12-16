/**
 * @jest-environment node
 */
import { buildWeeklyDigestContent, selectDigestArticles, type DigestArticle } from '@/features/newsletter/lib/digest-template'
import { resolveNewsletterConfig } from '@/features/newsletter/lib/newsletter-config'
import { buildWeeklyDigestCampaign, weeklyDigestCampaignId } from '@/features/newsletter/services/campaign-service'
import { createMemoryNewsletterStore } from '@/features/newsletter/services/newsletter-store'
import { UNSUBSCRIBE_URL_PLACEHOLDER } from '@/features/newsletter/types'

const now = new Date('2026-12-14T08:00:00.000Z') // Monday 08:00 UTC
const a = (id: string, locale: string, day: number, extra: Partial<DigestArticle> = {}): DigestArticle => ({
  id, title: 'Title ' + id, excerpt: 'Excerpt ' + id, slug: 'slug-' + id, locale,
  publishedAt: new Date(Date.UTC(2026, 11, day, 12)).toISOString(), ...extra,
})
const articles = [
  a('en1', 'en', 13, { translationGroupId: 'g1' }),
  a('uk1', 'uk', 12, { translationGroupId: 'g1' }),
  a('en2', 'en', 10, { title: 'Ring <beta> & you' }),
  a('old', 'en', 1),
]

describe('weekly digest builder', () => {
  it('selects the last 7 days, native locale first, English fallback without duplicate translations', () => {
    const since = new Date(now.getTime() - 7 * 86400000)
    expect(selectDigestArticles(articles, { since, until: now, locale: 'en', limit: 8 }).map((x) => x.id)).toEqual(['en1', 'en2'])
    expect(selectDigestArticles(articles, { since, until: now, locale: 'uk', limit: 8 }).map((x) => x.id)).toEqual(['uk1', 'en2'])
    expect(selectDigestArticles(articles, { since, until: now, locale: 'en', limit: 1 })).toHaveLength(1)
  })

  it('renders escaped html, text, telegram html and the unsubscribe placeholder', () => {
    const c = buildWeeklyDigestContent({ articles: [articles[2]], locale: 'en', baseUrl: 'https://ring-platform.org/', siteName: 'Ring Platform', periodEnd: now, lookbackDays: 7 })
    expect(c.subject).toBe('Ring Platform: news of the week (2026-12-14)')
    expect(c.html).toContain('Ring &lt;beta&gt; &amp; you')
    expect(c.html).toContain('https://ring-platform.org/en/news/slug-en2')
    expect(c.html).toContain(UNSUBSCRIBE_URL_PLACEHOLDER)
    expect(c.text).toContain('https://ring-platform.org/en/news/slug-en2')
    expect(c.telegramHtml).toContain('<a href="https://ring-platform.org/en/news/slug-en2">Ring &lt;beta&gt; &amp; you</a>')
    const uk = buildWeeklyDigestContent({ articles: [articles[1]], locale: 'uk', baseUrl: 'https://ring-platform.org', siteName: 'Ring', periodEnd: now, lookbackDays: 7 })
    expect(uk.subject).toContain('новини тижня')
  })

  it('builds one auto-approved campaign per day and skips empty weeks', async () => {
    const store = createMemoryNewsletterStore()
    const config = resolveNewsletterConfig({ enabled: true, senderChannelId: 'ring-platform', excludedChannelIds: ['support'], weeklyDigest: { enabled: true, autoSend: true } })
    const deps = {
      store, config, locales: ['en', 'uk'], baseUrl: 'https://ring-platform.org', siteName: 'Ring Platform', now,
      fetchArticles: async (o: { since: Date; until: Date; locale: string; limit: number }) => selectDigestArticles(articles, o),
    }
    const r1 = await buildWeeklyDigestCampaign(deps)
    expect(r1.status).toBe('created')
    if (r1.status !== 'created') throw new Error('expected created')
    expect(r1.campaign).toMatchObject({ id: weeklyDigestCampaignId(now), status: 'approved', senderChannelId: 'ring-platform', listId: 'weekly-news' })
    expect(Object.keys(r1.campaign.content).sort()).toEqual(['en', 'uk'])
    expect((await buildWeeklyDigestCampaign(deps)).status).toBe('exists')
    expect((await buildWeeklyDigestCampaign({ ...deps, now: new Date('2026-12-21T08:00:00Z'), fetchArticles: async () => [] })).status).toBe('no_articles')
    expect((await buildWeeklyDigestCampaign({ ...deps, config: resolveNewsletterConfig({ enabled: false }) })).status).toBe('disabled')
    const draft = await buildWeeklyDigestCampaign({ ...deps, now: new Date('2026-12-15T08:00:00Z'), config: { ...config, weeklyDigest: { ...config.weeklyDigest, autoSend: false } } })
    expect(draft.status === 'created' && draft.campaign.status).toBe('draft')
  })

  it('refuses a support sender', async () => {
    const store = createMemoryNewsletterStore()
    const config = resolveNewsletterConfig({ enabled: true, senderChannelId: 'support', excludedChannelIds: ['support'], weeklyDigest: { enabled: true } })
    await expect(
      buildWeeklyDigestCampaign({ store, config, locales: ['en'], baseUrl: 'https://x', siteName: 'X', now, fetchArticles: async () => articles }),
    ).rejects.toThrow(/excluded/)
  })

  it('config defaults keep the module off', () => {
    const c = resolveNewsletterConfig(undefined)
    expect(c.enabled).toBe(false)
    expect(c.weeklyDigest).toMatchObject({ enabled: false, cronUtc: '0 8 * * 1', maxArticles: 8, autoSend: false })
  })
})
