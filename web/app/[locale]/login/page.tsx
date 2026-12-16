import type { Metadata } from 'next'
import { Suspense } from 'react'
import UnifiedLoginInline from '@/features/auth/components/unified-login-inline'
import { LoginSheetFrame } from '@/features/auth/components/login-sheet-chrome'
import { LocalePageProps } from '@/utils/page-props'
import { routing } from '@/i18n/routing'
import type { Locale } from '@/i18n/shared'
import { buildLocalizedMetadata } from '@/lib/seo-metadata'
import { getTranslations, setRequestLocale } from 'next-intl/server'
import { LoginAuthenticatedRedirect } from '@/features/auth/components/login-authenticated-redirect'
import { LocaleLayoutFallback } from '@/components/layout/locale-layout-fallback'
import { getBrandName } from '@/lib/site-branding'
import { isTelegramOidcConfigured } from '@/lib/auth/telegram-oidc'

type LoginParams = Record<string, never>

function firstSearchParam(value: string | string[] | undefined): string | undefined {
  if (typeof value === 'string') return value
  if (Array.isArray(value) && value[0]) return value[0]
  return undefined
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>
}): Promise<Metadata> {
  const { locale: localeParam } = await params
  const locale = routing.locales.includes(localeParam as Locale)
    ? (localeParam as Locale)
    : routing.defaultLocale
  setRequestLocale(locale)
  return buildLocalizedMetadata({
    locale,
    path: 'auth.login',
    pathname: '/login',
    robots: { index: false, follow: false },
  })
}

export default function LoginPage(props: LocalePageProps<LoginParams>) {
  return (
    <Suspense fallback={<LocaleLayoutFallback />}>
      <LoginPageInner {...props} />
    </Suspense>
  )
}

async function LoginPageInner(props: LocalePageProps<LoginParams>) {
  const params = await props.params
  const searchParams = await props.searchParams

  const locale = routing.locales.includes(params.locale as Locale)
    ? (params.locale as Locale)
    : routing.defaultLocale

  const rawFrom = searchParams.from ?? searchParams.callbackUrl ?? searchParams.returnTo
  const from =
    typeof rawFrom === 'string'
      ? rawFrom
      : Array.isArray(rawFrom) && rawFrom[0]
        ? rawFrom[0]
        : undefined

  const hasOAuthCallbackParams = Boolean(
    firstSearchParam(searchParams.code) ||
      firstSearchParam(searchParams.state) ||
      firstSearchParam(searchParams.error) ||
      firstSearchParam(searchParams.session_state),
  )

  const tPages = await getTranslations('pages')
  const authError = firstSearchParam(searchParams.error)
  const siteName = getBrandName()

  return (
    <>
      <LoginAuthenticatedRedirect
        from={from}
        locale={locale}
        disabled={hasOAuthCallbackParams}
      />
      <LoginSheetFrame
        heading={
          <>
            <h1 className="text-3xl font-bold sm:text-4xl">{tPages('login.title')}</h1>
            <p className="mt-2 text-muted-foreground">{tPages('login.subtitle', { siteName })}</p>
          </>
        }
      >
        <UnifiedLoginInline
          from={from}
          variant="sheet"
          locale={locale}
          initialAuthError={authError}
          telegramOidcConfigured={isTelegramOidcConfigured()}
        />
      </LoginSheetFrame>
    </>
  )
}
