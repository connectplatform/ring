/**
 * @jest-environment node
 */
import { webcrypto } from 'node:crypto'
import type { NextRequest } from 'next/server'
import { encode } from 'next-auth/jwt'

if (typeof globalThis.crypto?.getRandomValues !== 'function') {
  Object.defineProperty(globalThis, 'crypto', { value: webcrypto, configurable: true })
}
import { authSessionTokenCookieName } from '@/lib/auth/auth-cookie-names'
import { readProxySessionToken } from '@/lib/auth/read-proxy-session-token'

describe('readProxySessionToken', () => {
  const secret = 'test-secret-test-secret-test-secret'
  const previous = {
    AUTH_SECRET: process.env.AUTH_SECRET,
    NEXTAUTH_SECRET: process.env.NEXTAUTH_SECRET,
    AUTH_USE_SECURE_COOKIES: process.env.AUTH_USE_SECURE_COOKIES,
  }

  beforeEach(() => {
    process.env.AUTH_SECRET = secret
    delete process.env.NEXTAUTH_SECRET
    process.env.AUTH_USE_SECURE_COOKIES = 'false'
  })

  afterAll(() => {
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) delete process.env[key]
      else process.env[key] = value
    }
  })

  it('reads a token sealed with the clone cookie name as salt', async () => {
    const cookieName = authSessionTokenCookieName(false)
    const jwt = await encode({
      token: { sub: 'user-1', needsOnboarding: true },
      secret,
      salt: cookieName,
    })
    const req = { headers: new Headers({ cookie: `${cookieName}=${jwt}` }) } as NextRequest
    const token = await readProxySessionToken(req)
    expect(token?.sub).toBe('user-1')
    expect(token?.needsOnboarding).toBe(true)
  })

  it('does not read a token sealed with the default Auth.js salt', async () => {
    const cookieName = authSessionTokenCookieName(false)
    const jwt = await encode({
      token: { sub: 'user-1' },
      secret,
      salt: 'authjs.session-token',
    })
    const req = { headers: new Headers({ cookie: `${cookieName}=${jwt}` }) } as NextRequest
    const token = await readProxySessionToken(req)
    expect(token).toBeNull()
  })
})
