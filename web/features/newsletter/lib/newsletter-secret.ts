import 'server-only'
import { resolveHmacSigningSecret } from '@/lib/auth/hmac-signing-secret'

/**
 * Token secret: NEWSLETTER_TOKEN_SECRET when set, else the shared HMAC secret (AUTH_SECRET) for
 * purpose 'newsletter'. Rotating it invalidates unsubscribe links in mail already sent.
 * Never logged.
 */
export function getNewsletterTokenSecret(): string | null {
  const own = process.env.NEWSLETTER_TOKEN_SECRET?.trim()
  if (own && own.length >= 16) return own
  return resolveHmacSigningSecret('newsletter')
}
