import { NextResponse, NextRequest } from 'next/server'
import { routing, type Locale } from '@/i18n/routing-config'
import { ROUTES } from '@/constants/routes'
import {
  applyIntlMiddlewareOutcome,
  detectLanguageSwitch,
  intlMiddleware,
  isIntlSelfReferentialRedirect,
  stripLocaleFromPathname,
  finalizeIntlResponse,
  nextWithPathHeaders,
  stampPreferredLocaleCookie,
  withUpstreamPathHeaders,
} from '@/lib/proxy-intl'
import {
  REF_COOKIE_MAX_AGE_SECONDS,
  REF_COOKIE_NAME,
  REF_VISIBLE_COOKIE_NAME,
} from '@/features/refcodes/constants'
import { acceptPrefersMarkdown } from '@/lib/docs/docs-agent-accept'
import { authUsesSecureCookies, hasAuthSessionCookie } from '@/lib/auth/auth-cookie-names'
import { proxyAuthGate } from '@/lib/auth/proxy-session-gate'
import { readProxySessionToken } from '@/lib/auth/read-proxy-session-token'
import { publicOrigin } from '@/lib/proxy-intl'

/**
 * next-intl + optimistic session-cookie gate for (protected), admin, and confidential routes.
 * /profile and /settings keep the `from` query. Other protected paths use `callbackUrl`.
 * The needsOnboarding redirect stays off (PROXY_NEEDS_ONBOARDING_REDIRECT) until the
 * cookieName+salt token read is verified on a clone.
 * Role checks and account status stay in layouts via auth(). Do not wrap this function in auth().
 * Next.js 16: proxy.ts replaces middleware.ts.
 */
export default async function proxy(req: NextRequest) {
  try {
    const { pathname } = req.nextUrl

    if (
      pathname.startsWith('/api') ||
      pathname.startsWith('/_next') ||
      pathname.startsWith('/favicon.ico') ||
      pathname.includes('.')
    ) {
      return NextResponse.next()
    }

    // Docs Accept: text/markdown → same API as /.md twin (AWS-style negotiation).
    // Only when markdown q > html q so browsers keep HTML.
    {
      const localeFromPathEarly = pathname.split('/')[1] || routing.defaultLocale
      const localeEarly = routing.locales.includes(localeFromPathEarly as Locale)
        ? localeFromPathEarly
        : routing.defaultLocale
      const strippedEarly = stripLocaleFromPathname(pathname)
      if (
        (strippedEarly === '/docs' || strippedEarly.startsWith('/docs/')) &&
        acceptPrefersMarkdown(req.headers.get('accept'))
      ) {
        const slugPart =
          strippedEarly === '/docs' ? '' : strippedEarly.replace(/^\/docs\/?/, '')
        const destPath = slugPart
          ? `/api/docs/markdown/${localeEarly}/${slugPart}`
          : `/api/docs/markdown/${localeEarly}`
        return NextResponse.rewrite(new URL(destPath, req.url))
      }
    }

    const intlReq = withUpstreamPathHeaders(req)
    let i18nResponse = intlMiddleware(intlReq)
    if (i18nResponse) {
      const status = i18nResponse.status
      if (status >= 300 && status < 400) {
        if (isIntlSelfReferentialRedirect(intlReq, i18nResponse)) {
          i18nResponse = applyIntlMiddlewareOutcome(intlReq, i18nResponse)
        } else {
          return stampPreferredLocaleCookie(req, i18nResponse)
        }
      }
    }

    const localeFromPath = pathname.split('/')[1] || routing.defaultLocale
    const locale = routing.locales.includes(localeFromPath as Locale)
      ? localeFromPath
      : routing.defaultLocale

    const stripped = stripLocaleFromPathname(pathname)

    const isLoggedIn = hasAuthSessionCookie(
      intlReq.cookies.getAll(),
      authUsesSecureCookies(),
    )

    const isLanguageSwitch = detectLanguageSwitch(intlReq, stripped)

    const authGate = proxyAuthGate(stripped)
    if (authGate && !isLoggedIn && !isLanguageSwitch) {
      const url = new URL(ROUTES.LOGIN(locale as Locale), publicOrigin(intlReq))
      if (stripped === '/profile' || stripped === '/settings') {
        url.searchParams.set('from', pathname)
      } else if (authGate === 'callbackUrl') {
        url.searchParams.set('callbackUrl', `${stripped}${intlReq.nextUrl.search}`)
      }
      return NextResponse.redirect(url)
    }

    // Incomplete vitals → /login/onboarding. Off until readProxySessionToken is
    // verified on a real clone: the previous getToken() call omitted cookieName
    // and salt, so this redirect never fired against clone-prefixed cookies.
    const PROXY_NEEDS_ONBOARDING_REDIRECT = false
    const onboardingExempt =
      stripped.startsWith('/login') ||
      stripped.startsWith('/auth') ||
      stripped.startsWith('/register') ||
      stripped === '/'
    if (PROXY_NEEDS_ONBOARDING_REDIRECT && isLoggedIn && !onboardingExempt && !isLanguageSwitch) {
      const token = await readProxySessionToken(intlReq)
      if (token?.needsOnboarding === true) {
        const url = new URL(`/${locale}/login/onboarding`, publicOrigin(intlReq))
        url.searchParams.set('from', pathname)
        return NextResponse.redirect(url)
      }
    }

    const response = finalizeIntlResponse(req, intlReq, i18nResponse)
    const refParam = intlReq.nextUrl.searchParams.get('ref')?.trim()
    if (refParam && !intlReq.cookies.get(REF_COOKIE_NAME)?.value) {
      response.cookies.set(REF_COOKIE_NAME, refParam, {
        maxAge: REF_COOKIE_MAX_AGE_SECONDS,
        path: '/',
        sameSite: 'lax',
        httpOnly: true,
        secure: process.env.NODE_ENV === 'production',
      })
      response.cookies.set(REF_VISIBLE_COOKIE_NAME, refParam, {
        maxAge: REF_COOKIE_MAX_AGE_SECONDS,
        path: '/',
        sameSite: 'lax',
        httpOnly: false,
        secure: process.env.NODE_ENV === 'production',
      })
    }
    return response
  } catch (error) {
    console.error('Proxy error:', error)
    return nextWithPathHeaders(req)
  }
}

export const config = {
  // Skip Next proxy for APIs, Next internals, and static public assets.
  // Without this, missing public files still get locale HTML shells for /scripts/*.js
  // (Unexpected token '<' in the browser). Explicit prefixes keep the early-return path honest.
  matcher: [
    '/((?!api|_next/static|_next/image|favicon.ico|scripts/|icons/|images/|fonts|styles/|acknowledgements/|firebase-messaging-sw\\.js|push-sw\\.js|.*\\..*).*)',
  ],
}
