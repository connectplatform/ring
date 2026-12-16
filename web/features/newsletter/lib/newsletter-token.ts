/**
 * HMAC-SHA256 signed newsletter tokens (unsubscribe links, RFC 8058 one-click).
 * Format: base64url(JSON payload).base64url(hmac). Pure: the secret is passed in.
 * Unsubscribe tokens do not expire (links in old mail must keep working).
 */
import { createHmac, timingSafeEqual } from 'crypto'

export type NewsletterTokenPurpose = 'unsubscribe' | 'confirm'

export interface NewsletterTokenPayload {
  /** subscriber id */
  s: string
  /** list id, or '*' for every list */
  l: string
  p: NewsletterTokenPurpose
  /** issued at (unix seconds) */
  iat: number
  /** optional expiry (unix seconds) */
  exp?: number
}

function b64url(buf: Buffer): string {
  return buf.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

function fromB64url(s: string): Buffer {
  const norm = s.replace(/-/g, '+').replace(/_/g, '/')
  return Buffer.from(norm + '='.repeat((4 - (norm.length % 4)) % 4), 'base64')
}

function mac(body: string, secret: string): Buffer {
  return createHmac('sha256', secret).update('ring-newsletter:' + body).digest()
}

export function signNewsletterToken(
  input: { subscriberId: string; listId?: string; purpose: NewsletterTokenPurpose; expiresInSec?: number; now?: number },
  secret: string,
): string {
  if (!secret) throw new Error('newsletter token secret missing')
  const iat = Math.floor((input.now ?? Date.now()) / 1000)
  const payload: NewsletterTokenPayload = { s: input.subscriberId, l: input.listId || '*', p: input.purpose, iat }
  if (input.expiresInSec) payload.exp = iat + input.expiresInSec
  const body = b64url(Buffer.from(JSON.stringify(payload), 'utf8'))
  return body + '.' + b64url(mac(body, secret))
}

export function verifyNewsletterToken(
  token: string | null | undefined,
  secret: string,
  purpose: NewsletterTokenPurpose,
  now: number = Date.now(),
): NewsletterTokenPayload | null {
  if (!token || !secret || typeof token !== 'string' || token.length > 2048) return null
  const parts = token.split('.')
  if (parts.length !== 2 || !parts[0] || !parts[1]) return null
  const expected = mac(parts[0], secret)
  const given = fromB64url(parts[1])
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return null
  try {
    const payload = JSON.parse(fromB64url(parts[0]).toString('utf8')) as NewsletterTokenPayload
    if (!payload || typeof payload.s !== 'string' || !payload.s || payload.p !== purpose) return null
    if (typeof payload.l !== 'string' || !payload.l) return null
    if (payload.exp && Math.floor(now / 1000) > payload.exp) return null
    return payload
  } catch {
    return null
  }
}
