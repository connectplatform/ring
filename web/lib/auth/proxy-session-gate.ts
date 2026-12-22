/**
 * Optimistic logged-out gate for proxy.ts.
 *
 * Answers with a real 307 before the App Router streams a `redirect()` from
 * inside a Suspense boundary. That streamed redirect is what throws React #310
 * ("Rendered more hooks than during the previous render") in Next's Router
 * while it handles the postponed `NEXT_REDIRECT` digest.
 *
 * This module is a pure path classifier. It does not read the filesystem and
 * it does not call `auth()`. A present cookie still falls through. Role checks
 * stay in the layout guards. A JWT `SUSPENDED` claim is handled by the proxy
 * after this gate; the live database read stays in SessionAuthGuard.
 */

export type ProxyAuthGate = 'callbackUrl' | 'bare'

/** Logged-out visitors may read these `(protected)` URLs. */
export function isPublicReadProtectedGroupPath(strippedPathname: string): boolean {
  if (strippedPathname === '/entities' || strippedPathname === '/opportunities') {
    return true
  }
  if (
    /^\/entities\/[^/]+$/.test(strippedPathname) &&
    strippedPathname !== '/entities/add' &&
    strippedPathname !== '/entities/my'
  ) {
    return true
  }
  if (
    /^\/opportunities\/[^/]+$/.test(strippedPathname) &&
    strippedPathname !== '/opportunities/add' &&
    strippedPathname !== '/opportunities/my'
  ) {
    return true
  }
  return false
}

const CALLBACK_PREFIXES = [
  '/contacts',
  '/editor',
  '/favorites',
  '/file-cabinet',
  '/my-news',
  '/profile',
  '/refcodes',
  '/settings',
  '/store/settings',
  '/tasks',
  '/vendor',
  '/wallet',
  '/warehouses',
] as const

const MEMBERSHIP_GATED = ['/membership/failure', '/membership/manage', '/membership/success'] as const

function matchesPrefix(path: string, prefix: string): boolean {
  return path === prefix || path.startsWith(`${prefix}/`)
}

function normalizePath(strippedPathname: string): string {
  const withSlash = strippedPathname.startsWith('/') ? strippedPathname : `/${strippedPathname}`
  if (withSlash.length > 1 && withSlash.endsWith('/')) return withSlash.slice(0, -1)
  return withSlash
}

/**
 * `bare` redirects to `/login` with no return query (admin, confidential).
 * `callbackUrl` redirects to login and keeps the path so sign-in can return.
 * `null` is public, including `/login` itself so the proxy cannot loop.
 */
export function proxyAuthGate(strippedPathname: string): ProxyAuthGate | null {
  const path = normalizePath(strippedPathname)
  if (path === '/login' || path.startsWith('/login/')) return null
  if (matchesPrefix(path, '/admin')) return 'bare'
  if (matchesPrefix(path, '/confidential')) return 'bare'
  if (matchesPrefix(path, '/account')) return 'bare'
  if (isPublicReadProtectedGroupPath(path)) return null
  if (CALLBACK_PREFIXES.some((prefix) => matchesPrefix(path, prefix))) return 'callbackUrl'
  if (path.startsWith('/entities/status')) return null
  if (path.startsWith('/opportunities/status')) return null
  if (matchesPrefix(path, '/entities') || matchesPrefix(path, '/opportunities')) return 'callbackUrl'
  if (MEMBERSHIP_GATED.some((prefix) => matchesPrefix(path, prefix))) return 'callbackUrl'
  if (path === '/notifications') return 'callbackUrl'
  if (
    path === '/news/create' ||
    matchesPrefix(path, '/news/edit') ||
    /^\/news\/[^/]+\/revise(?:\/|$)/.test(path)
  ) {
    return 'callbackUrl'
  }
  return null
}

/**
 * Query for the logged-out login redirect. `/profile` and `/settings` keep `from`.
 * `callbackUrl` keeps the stripped path. `bare` adds no query.
 */
export function loginGateSearchParams(args: {
  gate: ProxyAuthGate
  stripped: string
  pathname: string
  search: string
}): URLSearchParams {
  const params = new URLSearchParams()
  if (args.stripped === '/profile' || args.stripped === '/settings') {
    params.set('from', args.pathname)
  } else if (args.gate === 'callbackUrl') {
    params.set('callbackUrl', `${args.stripped}${args.search}`)
  }
  return params
}
