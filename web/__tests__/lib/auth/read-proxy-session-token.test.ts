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

  it('reads a __Secure- cookie when AUTH_USE_SECURE_COOKIES is true', async () => {
    process.env.AUTH_USE_SECURE_COOKIES = 'true'
    const cookieName = authSessionTokenCookieName(true)
    expect(cookieName.startsWith('__Secure-')).toBe(true)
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

  it('joins cookie.0 and cookie.1 without the unchunked name', async () => {
    const cookieName = authSessionTokenCookieName(false)
    const jwt = await encode({
      token: { sub: 'user-2', needsOnboarding: false },
      secret,
      salt: cookieName,
    })
    const mid = Math.ceil(jwt.length / 2)
    const req = {
      headers: new Headers({
        cookie: `${cookieName}.0=${jwt.slice(0, mid)}; ${cookieName}.1=${jwt.slice(mid)}`,
      }),
    } as NextRequest
    const token = await readProxySessionToken(req)
    expect(token?.sub).toBe('user-2')
  })

  it('returns null for a garbage cookie', async () => {
    const cookieName = authSessionTokenCookieName(false)
    const req = { headers: new Headers({ cookie: `${cookieName}=not-a-jwt` }) } as NextRequest
    const token = await readProxySessionToken(req)
    expect(token).toBeNull()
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
