/**
 * @jest-environment node
 *
 * Skipped unless PROXY_CHECK_COOKIE, AUTH_SECRET, and AUTH_URL are set.
 * Does not flip PROXY_NEEDS_ONBOARDING_REDIRECT. Never logs the cookie or secret.
 */
import { webcrypto } from 'node:crypto'
import type { NextRequest } from 'next/server'
import { normalizeAccountStatus } from '@/features/auth/lib/account-status'

if (typeof globalThis.crypto?.getRandomValues !== 'function') {
  Object.defineProperty(globalThis, 'crypto', { value: webcrypto, configurable: true })
}

jest.mock('@/ring-config.json', () =>
  jest.requireActual(
    '/Users/insight/code/ringdom/ringdom-clones/ring-cherkasy-app/web/ring-config.json',
  ),
)

const live =
  Boolean(process.env.PROXY_CHECK_COOKIE) &&
  Boolean(process.env.AUTH_SECRET) &&
  Boolean(process.env.AUTH_URL)

const describeLive = live ? describe : describe.skip

describeLive('Cherkasy proxy session cookie', () => {
  it('decodes the clone cookie to the same session auth() returns', async () => {
    process.env.AUTH_USE_SECURE_COOKIES = 'true'
    const { authSessionTokenCookieName } = await import('@/lib/auth/auth-cookie-names')
    const { readProxySessionToken } = await import('@/lib/auth/read-proxy-session-token')

    const cookieName = authSessionTokenCookieName(true)
    expect(cookieName).toBe('__Secure-cherkasy-app.next-auth.session-token')

    const cookieHeader = process.env.PROXY_CHECK_COOKIE as string
    const chunked = cookieHeader.includes(`${cookieName}.0=`) && !cookieHeader.includes(`${cookieName}=`)
    const req = { headers: new Headers({ cookie: cookieHeader }) } as NextRequest
    const token = await readProxySessionToken(req)
    expect(token).not.toBeNull()

    const origin = (process.env.AUTH_URL as string).replace(/\/$/, '')
    const response = await fetch(`${origin}/api/auth/session`, {
      headers: { cookie: cookieHeader },
    })
    expect(response.ok).toBe(true)
    const session = (await response.json()) as {
      user?: { id?: string; needsOnboarding?: boolean; accountStatus?: string }
    }

    const subMatches = token?.sub === session.user?.id
    const userIdMatches = token?.userId === session.user?.id
    const onboardingMatches = token?.needsOnboarding === session.user?.needsOnboarding
    const statusMatches =
      normalizeAccountStatus(
        typeof token?.accountStatus === 'string' ? token.accountStatus : undefined,
      ) === normalizeAccountStatus(session.user?.accountStatus)

    // Match booleans only. Do not print the cookie or the secret.
    console.info({
      chunked,
      decoded: token != null,
      subMatches,
      userIdMatches,
      onboardingMatches,
      statusMatches,
    })

    expect(subMatches).toBe(true)
    expect(userIdMatches).toBe(true)
    expect(onboardingMatches).toBe(true)
    expect(statusMatches).toBe(true)
  })
})
