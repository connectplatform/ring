/**
 * Clone-prefixed Auth.js cookie names (localhost multi-clone DX).
 * `ring-greenfood-live` → `greenfood-live.next-auth.session-token`
 * so JWTSessionError is not shared across clones on :3000.
 */
import concrete from '@/ring-config.json'

export function authCookieSlug(): string {
  const name = String(
    (concrete as { clone?: { name?: string } }).clone?.name ?? '',
  ).trim()
  if (!name) return ''
  return name.replace(/^ring-/, '')
}

/** Unprefixed Auth.js v4-compat names this codebase historically used. */
const AUTH_COOKIE_STEM = {
  sessionToken: 'next-auth.session-token',
  callbackUrl: 'next-auth.callback-url',
  csrfToken: 'next-auth.csrf-token',
} as const

function prefixedStem(stem: string): string {
  const slug = authCookieSlug()
  return slug ? `${slug}.${stem}` : stem
}

/**
 * Same secure-cookie decision as Auth.js in `auth.ts`.
 * The proxy must use this, not the inbound protocol: a TLS-terminating
 * ingress can present HTTP to the pod while the browser holds `__Secure-` cookies.
 */
export function authUsesSecureCookies(): boolean {
  if (process.env.AUTH_USE_SECURE_COOKIES === 'true') return true
  if (process.env.AUTH_USE_SECURE_COOKIES === 'false') return false
  const authUrl = process.env.AUTH_URL || process.env.NEXTAUTH_URL || ''
  return process.env.NODE_ENV === 'production' && authUrl.startsWith('https://')
}

export function authSessionTokenCookieName(useSecureCookies: boolean): string {
  const stem = prefixedStem(AUTH_COOKIE_STEM.sessionToken)
  return useSecureCookies ? `__Secure-${stem}` : stem
}

export function authCallbackUrlCookieName(useSecureCookies: boolean): string {
  const stem = prefixedStem(AUTH_COOKIE_STEM.callbackUrl)
  return useSecureCookies ? `__Secure-${stem}` : stem
}

export function authCsrfTokenCookieName(useSecureCookies: boolean): string {
  const stem = prefixedStem(AUTH_COOKIE_STEM.csrfToken)
  return useSecureCookies ? `__Secure-${stem}` : stem
}

/**
 * True when the browser sent this clone's session cookie, including the
 * `name.0`, `name.1` chunks Auth.js uses once the JWT exceeds the cookie size.
 * Legacy unprefixed names are ignored: `auth()` does not read them.
 */
export function hasAuthSessionCookie(
  cookies: ReadonlyArray<{ name: string; value: string }>,
  useSecureCookies: boolean,
): boolean {
  const name = authSessionTokenCookieName(useSecureCookies)
  const chunkPrefix = `${name}.`
  return cookies.some((cookie) => {
    if (!cookie.value) return false
    if (cookie.name === name) return true
    if (!cookie.name.startsWith(chunkPrefix)) return false
    return /^\d+$/.test(cookie.name.slice(chunkPrefix.length))
  })
}

/** Edge/proxy: read this clone's session cookie, then legacy unprefixed names. */
export function sessionTokenCookieCandidates(useSecureCookies: boolean): string[] {
  const named = authSessionTokenCookieName(useSecureCookies)
  const unprefixed = useSecureCookies
    ? `__Secure-${AUTH_COOKIE_STEM.sessionToken}`
    : AUTH_COOKIE_STEM.sessionToken
  const extra = [
    AUTH_COOKIE_STEM.sessionToken,
    `__Secure-${AUTH_COOKIE_STEM.sessionToken}`,
    'authjs.session-token',
    '__Secure-authjs.session-token',
  ]
  return [...new Set([named, unprefixed, ...extra])]
}
