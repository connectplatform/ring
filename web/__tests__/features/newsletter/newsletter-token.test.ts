/**
 * @jest-environment node
 */
import { signNewsletterToken, verifyNewsletterToken } from '@/features/newsletter/lib/newsletter-token'

const SECRET = 'test-secret-0123456789abcdef'

describe('newsletter unsubscribe token', () => {
  it('round-trips subscriber, list and purpose', () => {
    const t = signNewsletterToken({ subscriberId: 'sub_1', listId: 'weekly-news', purpose: 'unsubscribe' }, SECRET)
    const p = verifyNewsletterToken(t, SECRET, 'unsubscribe')
    expect(p).toMatchObject({ s: 'sub_1', l: 'weekly-news', p: 'unsubscribe' })
  })
  it('rejects tampered payload, wrong secret and wrong purpose', () => {
    const t = signNewsletterToken({ subscriberId: 'sub_1', purpose: 'unsubscribe' }, SECRET)
    const [body, sig] = t.split('.')
    const forged = Buffer.from(JSON.stringify({ s: 'sub_2', l: '*', p: 'unsubscribe', iat: 1 })).toString('base64url')
    expect(verifyNewsletterToken(forged + '.' + sig, SECRET, 'unsubscribe')).toBeNull()
    expect(verifyNewsletterToken(body + '.' + sig, 'other-secret-0123456789', 'unsubscribe')).toBeNull()
    expect(verifyNewsletterToken(t, SECRET, 'confirm')).toBeNull()
    expect(verifyNewsletterToken('garbage', SECRET, 'unsubscribe')).toBeNull()
    expect(verifyNewsletterToken(t, '', 'unsubscribe')).toBeNull()
  })
  it('honours expiry when set', () => {
    const now = Date.UTC(2026, 0, 1)
    const t = signNewsletterToken({ subscriberId: 's', purpose: 'confirm', expiresInSec: 60, now }, SECRET)
    expect(verifyNewsletterToken(t, SECRET, 'confirm', now + 30_000)).not.toBeNull()
    expect(verifyNewsletterToken(t, SECRET, 'confirm', now + 120_000)).toBeNull()
  })
})
