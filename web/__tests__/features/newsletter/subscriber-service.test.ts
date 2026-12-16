/**
 * @jest-environment node
 */
import { createMemoryNewsletterStore } from '@/features/newsletter/services/newsletter-store'
import { ensureDefaultLists } from '@/features/newsletter/services/list-service'
import {
  importSubscribersCsv,
  subscribeEmail,
  subscribeTelegram,
  unsubscribeByToken,
  unsubscribeTelegram,
  subscribersToCsv,
} from '@/features/newsletter/services/subscriber-service'

const ctx = { secret: 'test-secret-0123456789abcdef', baseUrl: 'https://ring.example/' }
const at = '2026-12-01T00:00:00.000Z'

async function setup() {
  const store = createMemoryNewsletterStore()
  await ensureDefaultLists(store)
  return store
}

describe('subscriber service', () => {
  it('public subscribe is active immediately with a signed unsubscribe token and RFC 8058 headers', async () => {
    const store = await setup()
    const r = await subscribeEmail(store, { email: ' Anna@Example.org ', listSlug: 'weekly-news', locale: 'uk', source: 'public_form', consent: { method: 'public_form', at } }, ctx)
    expect(r.created).toBe(true)
    expect(r.subscriber.email).toBe('anna@example.org')
    expect(r.subscriber.status).toBe('active')
    expect(r.subscriber.listIds).toEqual(['weekly-news'])
    expect(r.unsubscribeToken).toContain('.')
    expect(r.listUnsubscribeHeaders['List-Unsubscribe']).toMatch(/^<https:\/\/ring\.example\/api\/newsletter\/unsubscribe\?t=/)
    expect(r.listUnsubscribeHeaders['List-Unsubscribe-Post']).toBe('List-Unsubscribe=One-Click')
    const again = await subscribeEmail(store, { email: 'anna@example.org', listSlug: 'monthly', locale: 'uk', source: 'public_form', consent: { method: 'public_form', at } }, ctx)
    expect(again.created).toBe(false)
    expect(again.subscriber.listIds.sort()).toEqual(['monthly', 'weekly-news'])
  })

  it('rejects invalid emails and unknown lists', async () => {
    const store = await setup()
    await expect(subscribeEmail(store, { email: 'nope', listSlug: 'weekly-news', locale: 'en', source: 'public_form', consent: { method: 'public_form', at } }, ctx)).rejects.toThrow('invalid_email')
    await expect(subscribeEmail(store, { email: 'a@b.co', listSlug: 'missing', locale: 'en', source: 'public_form', consent: { method: 'public_form', at } }, ctx)).rejects.toThrow('unknown_list')
  })

  it('unsubscribe token drops the list, then the subscriber; idempotent', async () => {
    const store = await setup()
    const r = await subscribeEmail(store, { email: 'b@example.org', listSlug: 'weekly-news', locale: 'en', source: 'public_form', consent: { method: 'public_form', at } }, ctx)
    const u = await unsubscribeByToken(store, r.unsubscribeToken, ctx.secret)
    expect(u.ok).toBe(true)
    expect(u.subscriber?.status).toBe('unsubscribed')
    expect((await unsubscribeByToken(store, r.unsubscribeToken, ctx.secret)).ok).toBe(true)
    expect((await unsubscribeByToken(store, r.unsubscribeToken + 'x', ctx.secret)).ok).toBe(false)
  })

  it('CSV import: attestation activates, no attestation stays pending, opt-outs are never resurrected', async () => {
    const store = await setup()
    const r = await subscribeEmail(store, { email: 'gone@example.org', listSlug: 'weekly-news', locale: 'en', source: 'public_form', consent: { method: 'public_form', at } }, ctx)
    await unsubscribeByToken(store, r.unsubscribeToken, ctx.secret)

    const csv = 'Email,Locale,Name\nnew@example.org,uk,New\n"gone@example.org",en,Gone\nbad-email,en,x\nnew@example.org,uk,dup\n'
    const res = await importSubscribersCsv(store, { csv, listSlug: 'monthly', defaultLocale: 'en', consentAttested: true, attestedBy: 'admin@ring', note: 'event signups' }, ctx)
    expect(res).toMatchObject({ created: 1, updated: 1, invalid: 1, duplicates: 1, keptUnsubscribed: 1 })
    const active = await store.querySubscribers({ status: 'active' })
    expect(active.map((s) => s.email)).toEqual(['new@example.org'])
    expect(active[0].consent).toMatchObject({ method: 'admin_attestation', attestedBy: 'admin@ring' })
    expect(active[0].locale).toBe('uk')

    const res2 = await importSubscribersCsv(store, { csv: 'x@example.org\n', listSlug: 'monthly', defaultLocale: 'en', consentAttested: false, attestedBy: 'admin@ring' }, ctx)
    expect(res2.pending).toBe(1)
    expect(subscribersToCsv(await store.querySubscribers({})).split('\n')[0]).toContain('consentMethod')
  })

  it('telegram /news and /stop_news', async () => {
    const store = await setup()
    expect((await subscribeTelegram(store, { telegramId: '42', listSlug: 'weekly-news', locale: 'en' })).already).toBe(false)
    expect((await subscribeTelegram(store, { telegramId: '42', listSlug: 'weekly-news', locale: 'en' })).already).toBe(true)
    expect(await unsubscribeTelegram(store, '42')).toBe(true)
    expect(await unsubscribeTelegram(store, '42')).toBe(false)
  })
})
