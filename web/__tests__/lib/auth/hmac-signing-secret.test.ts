/**
 * @jest-environment node
 */
jest.mock('server-only', () => ({}), { virtual: true })
jest.mock('next/headers', () => ({ cookies: jest.fn() }))

import {
  DOCKER_BUILD_PLACEHOLDER_SECRET,
  __resetHmacSigningSecretWarnings,
  resolveHmacSigningSecret,
} from '@/lib/auth/hmac-signing-secret'
import { signCurtainOffer, verifyCurtainOfferToken } from '@/features/curtain/lib/offer-token'
import { signTelegramLinkIntent, verifyTelegramLinkIntent } from '@/lib/auth/telegram-link-intent'
import { createHmac } from 'crypto'

const env = process.env as Record<string, string | undefined>
const saved = { NODE_ENV: env.NODE_ENV, AUTH_SECRET: env.AUTH_SECRET, NEXTAUTH_SECRET: env.NEXTAUTH_SECRET }

function setEnv(next: { NODE_ENV?: string; AUTH_SECRET?: string; NEXTAUTH_SECRET?: string }) {
  for (const key of ['NODE_ENV', 'AUTH_SECRET', 'NEXTAUTH_SECRET'] as const) {
    if (next[key] === undefined) delete env[key]
    else env[key] = next[key]
  }
}

const payload = {
  offerId: 'product:sku',
  productId: 'sku',
  authorUserId: 'author-1',
  newsArticleId: 'article-1',
  issuedAt: Date.now(),
}

function forgeWith(key: string, body: object): string {
  const encoded = Buffer.from(JSON.stringify(body)).toString('base64url')
  return `${encoded}.${createHmac('sha256', key).update(encoded).digest('base64url')}`
}

let errorSpy: jest.SpyInstance
beforeEach(() => {
  __resetHmacSigningSecretWarnings()
  errorSpy = jest.spyOn(console, 'error').mockImplementation(() => undefined)
})
afterEach(() => {
  errorSpy.mockRestore()
  setEnv(saved)
})

describe('resolveHmacSigningSecret', () => {
  it('prefers AUTH_SECRET, then NEXTAUTH_SECRET', () => {
    setEnv({ NODE_ENV: 'production', AUTH_SECRET: 'a'.repeat(32), NEXTAUTH_SECRET: 'b'.repeat(32) })
    expect(resolveHmacSigningSecret('x')).toBe('a'.repeat(32))
    setEnv({ NODE_ENV: 'production', NEXTAUTH_SECRET: 'b'.repeat(32) })
    expect(resolveHmacSigningSecret('x')).toBe('b'.repeat(32))
  })

  it('fails closed in production with no secret, a blank secret or the build placeholder', () => {
    setEnv({ NODE_ENV: 'production' })
    expect(resolveHmacSigningSecret('x')).toBeNull()
    setEnv({ NODE_ENV: 'production', AUTH_SECRET: '   ' })
    expect(resolveHmacSigningSecret('x')).toBeNull()
    setEnv({ NODE_ENV: 'production', AUTH_SECRET: DOCKER_BUILD_PLACEHOLDER_SECRET })
    expect(resolveHmacSigningSecret('x')).toBeNull()
    setEnv({ NODE_ENV: 'production', AUTH_SECRET: 'short' })
    expect(resolveHmacSigningSecret('x')).toBeNull()
    expect(errorSpy).toHaveBeenCalled()
  })

  it('uses a dev-only key outside production', () => {
    setEnv({ NODE_ENV: 'development' })
    expect(resolveHmacSigningSecret('curtain-offer')).toBe('ring-curtain-offer-dev-only')
  })
})

describe('curtain offer token without a secret in production', () => {
  it('refuses to sign and rejects tokens forged with the old fixed key', () => {
    setEnv({ NODE_ENV: 'production' })
    expect(signCurtainOffer(payload)).toBeUndefined()
    const forged = forgeWith('ring-curtain-offer-dev', { ...payload, authorUserId: 'attacker' })
    expect(verifyCurtainOfferToken(forged)).toBeNull()
  })

  it('rejects old-fallback forgeries when a real secret is set, and round-trips real tokens', () => {
    setEnv({ NODE_ENV: 'production', AUTH_SECRET: 'z'.repeat(40) })
    const forged = forgeWith('ring-curtain-offer-dev', payload)
    expect(verifyCurtainOfferToken(forged)).toBeNull()
    const token = signCurtainOffer(payload)
    expect(token).toBeDefined()
    expect(verifyCurtainOfferToken(token as string)?.authorUserId).toBe('author-1')
  })
})

describe('telegram link intent without a secret in production', () => {
  it('refuses to sign and rejects a cookie forged with the old fixed key', () => {
    setEnv({ NODE_ENV: 'production' })
    const exp = Math.floor(Date.now() / 1000) + 600
    expect(() => signTelegramLinkIntent('victim', exp)).toThrow(/secret/)
    const body = `victim.${exp}`
    const mac = createHmac('sha256', 'ring-telegram-link-dev').update(body).digest('base64url')
    expect(verifyTelegramLinkIntent(`${body}.${mac}`)).toBeNull()
  })

  it('round-trips when a secret is configured', () => {
    setEnv({ NODE_ENV: 'production', AUTH_SECRET: 'q'.repeat(40) })
    const exp = Math.floor(Date.now() / 1000) + 600
    expect(verifyTelegramLinkIntent(signTelegramLinkIntent('user-1', exp))).toBe('user-1')
  })
})
