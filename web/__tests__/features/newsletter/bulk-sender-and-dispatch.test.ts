/**
 * @jest-environment node
 */
import { assertBulkSenderAllowed, isBulkSenderAllowed } from '@/features/newsletter/lib/channel-guard'
import { deliveryKey } from '@/features/newsletter/lib/delivery-key'
import { createBulkMailer } from '@/features/newsletter/services/bulk-mailer'
import { createMemoryNewsletterStore } from '@/features/newsletter/services/newsletter-store'
import { ensureDefaultLists } from '@/features/newsletter/services/list-service'
import { subscribeEmail, subscribeTelegram } from '@/features/newsletter/services/subscriber-service'
import { dispatchCampaigns } from '@/features/newsletter/services/dispatcher'
import { setCampaignStatus } from '@/features/newsletter/services/campaign-service'
import { isCronAuthorized } from '@/features/newsletter/lib/cron-auth'
import { toCsvCell } from '@/features/newsletter/lib/email-utils'
import { UNSUBSCRIBE_URL_PLACEHOLDER, type NewsletterCampaign } from '@/features/newsletter/types'

const smtp = { host: 'mail.subiworx.com', port: 587, secure: false, auth: { user: 'info@ring-platform.org', pass: 'x' }, from: 'Ring Platform <info@ring-platform.org>' }

describe('excluded-channel guard', () => {
  it('blocks support, allows ring-platform', () => {
    expect(isBulkSenderAllowed('support', ['support'])).toBe(false)
    expect(isBulkSenderAllowed('SUPPORT', ['support'])).toBe(false)
    expect(isBulkSenderAllowed('ring-platform', ['support'])).toBe(true)
    expect(isBulkSenderAllowed('', [])).toBe(false)
    expect(() => assertBulkSenderAllowed('support', ['support'])).toThrow(/excluded/)
  })

  it('bulk mailer never sends from support and never prefixes Re:', async () => {
    const sent: Array<Record<string, unknown>> = []
    const created: string[] = []
    const mailer = createBulkMailer({
      excludedChannelIds: ['support'],
      emailsPerSecond: 5,
      resolveSmtp: () => smtp,
      createTransport: (s) => {
        created.push(s.host)
        return { sendMail: async (m) => (sent.push(m), { messageId: 'm' + sent.length }) }
      },
    })
    const msg = { to: 'a@example.org', subject: 'Weekly news', html: '<p>x</p>', text: 'x', listUnsubscribeUrl: 'https://ring.example/api/newsletter/unsubscribe?t=abc' }
    await expect(mailer.send('support', msg)).rejects.toThrow(/excluded/)
    await mailer.send('ring-platform', msg)
    await mailer.send('ring-platform', { ...msg, to: 'b@example.org' })
    expect(created).toHaveLength(1) // pooled per channel
    expect(sent).toHaveLength(2)
    expect(sent[0].subject).toBe('Weekly news')
    expect(sent[0].from).toBe('Ring Platform <info@ring-platform.org>')
    expect(sent[0].headers).toMatchObject({
      'List-Unsubscribe': '<https://ring.example/api/newsletter/unsubscribe?t=abc>',
      'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
      Precedence: 'bulk',
    })
  })
})

describe('idempotent delivery', () => {
  it('builds campaign:channel:subscriber keys', () => {
    expect(deliveryKey('weekly-news-2026-12-14', 'email', 'sub_1')).toBe('weekly-news-2026-12-14:email:sub_1')
    expect(() => deliveryKey('', 'email', 's')).toThrow()
  })

  it('a second dispatch never resends, batches resume, 403 marks telegram unreachable', async () => {
    const store = createMemoryNewsletterStore()
    await ensureDefaultLists(store)
    const ctx = { secret: 'test-secret-0123456789abcdef', baseUrl: 'https://ring.example' }
    for (const e of ['a@x.org', 'b@x.org', 'c@x.org']) {
      await subscribeEmail(store, { email: e, listSlug: 'weekly-news', locale: 'en', source: 'public_form', consent: { method: 'public_form', at: 'now' } }, ctx)
    }
    await subscribeTelegram(store, { telegramId: '77', listSlug: 'weekly-news', locale: 'uk' })
    const c: NewsletterCampaign = {
      id: 'weekly-news-2026-12-14', type: 'weekly_news', listId: 'weekly-news', channel: 'both', senderChannelId: 'ring-platform', defaultLocale: 'en',
      content: { en: { subject: 'S', html: '<a href="' + UNSUBSCRIBE_URL_PLACEHOLDER + '">u</a>', text: 'u: ' + UNSUBSCRIBE_URL_PLACEHOLDER, telegramHtml: '<b>S</b>' } },
      status: 'approved', createdAt: 'a', updatedAt: 'a',
    }
    await store.saveCampaign(c)
    const emails: Array<{ to: string; html: string; text: string }> = []
    const deps = {
      store, ...ctx, excludedChannelIds: ['support'], telegramEnabled: true,
      sendEmail: async (_ch: string, m: { to: string; html: string; text: string }) => (emails.push(m), { messageId: 'id' }),
      sendTelegram: async () => ({ ok: false, unreachable: true }),
    }
    const r1 = await dispatchCampaigns(deps, { batchSize: 2 })
    expect(r1.campaigns[0]).toMatchObject({ sent: 2, done: false })
    const r2 = await dispatchCampaigns(deps, { batchSize: 10 })
    expect(r2.campaigns[0]).toMatchObject({ sent: 1, skipped: 1, done: true })
    expect(emails.map((e) => e.to).sort()).toEqual(['a@x.org', 'b@x.org', 'c@x.org'])
    expect(emails[0].text).toMatch(/https:\/\/ring\.example\/api\/newsletter\/unsubscribe\?t=/)
    expect(emails[0].html).not.toContain(UNSUBSCRIBE_URL_PLACEHOLDER)
    const r3 = await dispatchCampaigns(deps, { batchSize: 10 })
    expect(r3.campaigns).toHaveLength(0)
    expect(emails).toHaveLength(3)
    expect((await store.getSubscriber('tg_77'))?.telegramReachable).toBe(false)
    expect((await store.getCampaign(c.id))?.status).toBe('sent')
  })

  it('a support sender campaign stops without sending', async () => {
    const store = createMemoryNewsletterStore()
    await ensureDefaultLists(store)
    const ctx = { secret: 'test-secret-0123456789abcdef', baseUrl: 'https://ring.example' }
    await subscribeEmail(store, { email: 'a@x.org', listSlug: 'weekly-news', locale: 'en', source: 'public_form', consent: { method: 'public_form', at: 'now' } }, ctx)
    await store.saveCampaign({ id: 'c1', type: 'custom', listId: 'weekly-news', channel: 'email', senderChannelId: 'support', defaultLocale: 'en', content: { en: { subject: 'S', html: 'h', text: 't' } }, status: 'approved', createdAt: 'a', updatedAt: 'a' })
    const mailer = createBulkMailer({ excludedChannelIds: ['support'], emailsPerSecond: 1, resolveSmtp: () => smtp, createTransport: () => ({ sendMail: async () => { throw new Error('must not send') } }) })
    const r = await dispatchCampaigns({ store, ...ctx, excludedChannelIds: ['support'], telegramEnabled: false, sendEmail: (ch, m) => mailer.send(ch, m) }, { batchSize: 10 })
    expect(r.campaigns[0].error).toMatch(/excluded/)
    expect((await store.getCampaign('c1'))?.status).toBe('cancelled')
    expect(await store.listDeliveries('c1')).toHaveLength(0)
  })

  it('a support sender telegram-only campaign never sends either', async () => {
    const store = createMemoryNewsletterStore()
    await ensureDefaultLists(store)
    await subscribeTelegram(store, { telegramId: '77', listSlug: 'weekly-news', locale: 'en' })
    await store.saveCampaign({ id: 'c2', type: 'custom', listId: 'weekly-news', channel: 'telegram', senderChannelId: 'support', defaultLocale: 'en', content: { en: { subject: 'S', html: 'h', text: 't', telegramHtml: 'x' } }, status: 'approved', createdAt: 'a', updatedAt: 'a' })
    const tg: string[] = []
    const r = await dispatchCampaigns({ store, secret: 'test-secret-0123456789abcdef', baseUrl: 'https://ring.example', excludedChannelIds: ['support'], telegramEnabled: true, sendTelegram: async (chatId) => { tg.push(chatId); return { ok: true } } }, { batchSize: 10 })
    expect(tg).toHaveLength(0)
    expect(r.campaigns[0].error).toMatch(/excluded/)
    expect((await store.getCampaign('c2'))?.status).toBe('cancelled')
  })

  it('approve re-checks the excluded-channel guard', async () => {
    const store = createMemoryNewsletterStore()
    await store.saveCampaign({ id: 'c3', type: 'custom', listId: 'weekly-news', channel: 'email', senderChannelId: 'support', defaultLocale: 'en', content: { en: { subject: 'S', html: 'h', text: 't' } }, status: 'draft', createdAt: 'a', updatedAt: 'a' })
    await expect(setCampaignStatus(store, 'c3', 'approve', 'admin', new Date(), { excludedChannelIds: ['support'] })).rejects.toThrow(/excluded/)
    expect((await store.getCampaign('c3'))?.status).toBe('draft')
  })
})

describe('cron auth and csv safety', () => {
  it('rejects unset/blank CRON_SECRET and wrong bearer', () => {
    expect(isCronAuthorized('Bearer x', undefined)).toBe(false)
    expect(isCronAuthorized('Bearer ', '  ')).toBe(false)
    expect(isCronAuthorized('Bearer nope', 'secret-value')).toBe(false)
    expect(isCronAuthorized(null, 'secret-value')).toBe(false)
    expect(isCronAuthorized('Bearer secret-value', 'secret-value')).toBe(true)
  })
  it('neutralizes spreadsheet formulas', () => {
    for (const v of ['=1+1', '+1', '-1', '@SUM(A1)', '\tcmd', '\rcmd']) expect(toCsvCell(v).replace(/^"/, '').startsWith("'")).toBe(true)
    expect(toCsvCell('a@x.org')).toBe('a@x.org')
  })
})
