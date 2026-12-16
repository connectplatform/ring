import { getToken } from 'next-auth/jwt'
import type { NextRequest } from 'next/server'
import { authSessionTokenCookieName, authUsesSecureCookies } from '@/lib/auth/auth-cookie-names'

/**
 * Decode this clone's session cookie the way Auth.js does: `salt` is the cookie name.
 * Used by the proxy only. The needsOnboarding redirect that would call this stays off
 * until the read is verified on a real clone.
 */
export async function readProxySessionToken(req: NextRequest) {
  const secret = process.env.AUTH_SECRET || process.env.NEXTAUTH_SECRET
  if (!secret) return null
  const cookieName = authSessionTokenCookieName(authUsesSecureCookies())
  return getToken({
    req,
    secret,
    cookieName,
    salt: cookieName,
  })
}
