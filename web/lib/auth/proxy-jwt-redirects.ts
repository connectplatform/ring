import { ROUTES } from '@/constants/routes'
import type { Locale } from '@/i18n/shared'
import { normalizeAccountStatus } from '@/features/auth/lib/account-status'

/**
 * Off until a clone cookie decode matches `auth()`.
 * Rollback after a later enable: set this constant back to `false`.
 */
export const PROXY_NEEDS_ONBOARDING_REDIRECT = false

export function isOnboardingRedirectExempt(strippedPathname: string): boolean {
  return (
    strippedPathname.startsWith('/login') ||
    strippedPathname.startsWith('/auth') ||
    strippedPathname.startsWith('/register') ||
    strippedPathname === '/'
  )
}

/** Locale-aware vitals form URL. `from` is the request path, not an origin. */
export function proxyOnboardingRedirectPath(locale: Locale, fromPath: string): string {
  const params = new URLSearchParams()
  params.set('from', fromPath)
  return `${ROUTES.LOGIN_ONBOARDING(locale)}?${params.toString()}`
}

function normalizeStrippedPath(strippedPathname: string): string {
  const withSlash = strippedPathname.startsWith('/') ? strippedPathname : `/${strippedPathname}`
  if (withSlash.length > 1 && withSlash.endsWith('/')) return withSlash.slice(0, -1)
  return withSlash
}

/**
 * JWT-only suspension target. Missing status is ACTIVE and does not redirect.
 * Uses `normalizeAccountStatus`, the same normalizer as `accountStatusFromJwt`,
 * without importing the server-only module that also reads the database.
 */
export function proxySuspendedRedirectPath(
  token: { accountStatus?: unknown } | null,
  strippedPathname: string,
  locale: Locale,
): string | null {
  if (!token) return null
  if (normalizeStrippedPath(strippedPathname) === '/account/suspended') return null
  const raw = typeof token.accountStatus === 'string' ? token.accountStatus : undefined
  if (normalizeAccountStatus(raw) !== 'SUSPENDED') return null
  return ROUTES.ACCOUNT_SUSPENDED(locale)
}
