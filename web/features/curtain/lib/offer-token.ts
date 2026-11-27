import { createHmac, timingSafeEqual } from 'crypto'
import { CURTAIN_ATTR_MAX_AGE_SECONDS } from '@/features/curtain/constants'
import { resolveHmacSigningSecret } from '@/lib/auth/hmac-signing-secret'

export type CurtainOfferTokenPayload = {
  offerId: string
  productId: string
  authorUserId: string
  newsArticleId: string
  issuedAt: number
}

const SKEW_MS = 60_000

/** null = no usable secret in production: refuse to sign or verify (fail closed). */
function signingSecret(): string | null {
  return resolveHmacSigningSecret('curtain-offer')
}

function encode(payload: CurtainOfferTokenPayload): string {
  return Buffer.from(JSON.stringify(payload)).toString('base64url')
}

/**
 * Returns undefined when no signing secret is configured. The offer can still be
 * shown, but it carries no token, so it can never earn commission attribution.
 */
export function signCurtainOffer(payload: CurtainOfferTokenPayload): string | undefined {
  const secret = signingSecret()
  if (!secret) return undefined
  const body = encode(payload)
  const sig = createHmac('sha256', secret).update(body).digest('base64url')
  return `${body}.${sig}`
}

export function verifyCurtainOfferToken(token: string, now = Date.now()): CurtainOfferTokenPayload | null {
  const [body, sig] = token.split('.')
  if (!body || !sig || token.split('.').length !== 2) return null
  const secret = signingSecret()
  if (!secret) return null
  const expected = createHmac('sha256', secret).update(body).digest('base64url')
  try {
    const a = Buffer.from(sig)
    const b = Buffer.from(expected)
    if (a.length !== b.length || !timingSafeEqual(a, b)) return null
  } catch {
    return null
  }
  let payload: CurtainOfferTokenPayload
  try {
    payload = JSON.parse(Buffer.from(body, 'base64url').toString('utf8')) as CurtainOfferTokenPayload
  } catch {
    return null
  }
  if (!payload.offerId || !payload.productId || !payload.authorUserId || !payload.newsArticleId) return null
  if (!Number.isFinite(payload.issuedAt)) return null
  if (payload.issuedAt > now + SKEW_MS) return null
  if (now - payload.issuedAt > CURTAIN_ATTR_MAX_AGE_SECONDS * 1000) return null
  return payload
}
