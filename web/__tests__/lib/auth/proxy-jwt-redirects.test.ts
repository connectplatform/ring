/**
 * @jest-environment node
 */
import { ROUTES } from '@/constants/routes'
import { defaultLocale } from '@/i18n/shared'
import {
  isOnboardingRedirectExempt,
  PROXY_NEEDS_ONBOARDING_REDIRECT,
  proxyOnboardingRedirectPath,
  proxySuspendedRedirectPath,
} from '@/lib/auth/proxy-jwt-redirects'

const otherLocale = defaultLocale === 'en' ? 'uk' : 'en'

describe('proxy onboarding redirect', () => {
  it('stays off until the clone cookie check is recorded', () => {
    expect(PROXY_NEEDS_ONBOARDING_REDIRECT).toBe(false)
  })

  it('omits the default-locale prefix and keeps from as a path', () => {
    const url = proxyOnboardingRedirectPath(defaultLocale, '/vendor/products')
    expect(url).toBe(`${ROUTES.LOGIN_ONBOARDING(defaultLocale)}?from=%2Fvendor%2Fproducts`)
    expect(url.startsWith(`/${defaultLocale}/`)).toBe(false)
  })

  it('prefixes a non-default locale', () => {
    const url = proxyOnboardingRedirectPath(otherLocale, '/uk/vendor/products')
    expect(url.startsWith(`/${otherLocale}/login/onboarding?`)).toBe(true)
    expect(url).toContain('from=')
  })

  it('keeps login and onboarding out of the redirect so it cannot loop', () => {
    expect(isOnboardingRedirectExempt('/login')).toBe(true)
    expect(isOnboardingRedirectExempt('/login/onboarding')).toBe(true)
  })
})

describe('proxy suspended redirect', () => {
  it('does not redirect a null token, a missing status, or ACTIVE', () => {
    expect(proxySuspendedRedirectPath(null, '/vendor', defaultLocale)).toBeNull()
    expect(proxySuspendedRedirectPath({}, '/vendor', defaultLocale)).toBeNull()
    expect(
      proxySuspendedRedirectPath({ accountStatus: 'ACTIVE' }, '/vendor', defaultLocale),
    ).toBeNull()
  })

  it('sends SUSPENDED to the locale-aware suspended page, except on that page', () => {
    expect(
      proxySuspendedRedirectPath({ accountStatus: 'SUSPENDED' }, '/login', defaultLocale),
    ).toBe(ROUTES.ACCOUNT_SUSPENDED(defaultLocale))
    expect(
      proxySuspendedRedirectPath({ accountStatus: 'suspended' }, '/vendor', otherLocale),
    ).toBe(ROUTES.ACCOUNT_SUSPENDED(otherLocale))
    expect(
      proxySuspendedRedirectPath(
        { accountStatus: 'SUSPENDED' },
        '/account/suspended',
        defaultLocale,
      ),
    ).toBeNull()
  })
})
