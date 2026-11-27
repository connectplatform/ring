/**
 * Profile "Link Telegram" intent — bind OIDC callback to an already-signed-in Ring user.
 * Cookie is set before signIn('telegram') and consumed in the Auth.js signIn callback.
 */
import 'server-only'
import { cookies } from 'next/headers'
import { createHmac, timingSafeEqual } from 'crypto'
import { resolveHmacSigningSecret } from '@/lib/auth/hmac-signing-secret'

export const TELEGRAM_LINK_COOKIE = 'ring.telegram_link'

const MAX_AGE_SEC = 10 * 60

/** null = no usable secret in production: refuse to sign or verify (fail closed). */
function signingSecret(): string | null {
  return resolveHmacSigningSecret('telegram-link')
}

export function signTelegramLinkIntent(userId: string, exp: number): string {
  const secret = signingSecret()
  if (!secret) throw new Error('Telegram link intent: signing secret not configured')
  const payload = `${userId}.${exp}`
  const mac = createHmac('sha256', secret).update(payload).digest('base64url')
  return `${payload}.${mac}`
}

export function verifyTelegramLinkIntent(raw: string): string | null {
  const parts = raw.split('.')
  if (parts.length !== 3) return null
  const [userId, expStr, mac] = parts
  const exp = Number(expStr)
  if (!userId || !Number.isFinite(exp) || Date.now() / 1000 > exp) return null
  const secret = signingSecret()
  if (!secret) return null
  const expected = createHmac('sha256', secret)
    .update(`${userId}.${exp}`)
    .digest('base64url')
  try {
    const a = Buffer.from(mac)
    const b = Buffer.from(expected)
    if (a.length !== b.length || !timingSafeEqual(a, b)) return null
  } catch {
    return null
  }
  return userId
}

/** Set link-intent cookie for the current session user (call before OIDC signIn). */
export async function setTelegramLinkIntent(userId: string): Promise<void> {
  const id = String(userId || '').trim()
  if (!id) throw new Error('setTelegramLinkIntent: userId required')
  const exp = Math.floor(Date.now() / 1000) + MAX_AGE_SEC
  const jar = await cookies()
  jar.set(TELEGRAM_LINK_COOKIE, signTelegramLinkIntent(id, exp), {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
    maxAge: MAX_AGE_SEC,
  })
}

/** Read + clear link-intent; returns Ring userId to attach Telegram to, or null. */
export async function consumeTelegramLinkIntent(): Promise<string | null> {
  const jar = await cookies()
  const raw = jar.get(TELEGRAM_LINK_COOKIE)?.value
  jar.delete(TELEGRAM_LINK_COOKIE)
  if (!raw) return null
  return verifyTelegramLinkIntent(raw)
}
