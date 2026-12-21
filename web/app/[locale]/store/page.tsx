import type { Metadata } from 'next'
import { setRequestLocale } from 'next-intl/server'
import { ROUTES } from '@/constants/routes'
import type { Locale } from '@/i18n/shared'
import { routing } from '@/i18n/routing'
import StoreScreen from './store-screen'
import { buildLocalizedMetadata } from '@/lib/seo-metadata'
import { getSiteBaseUrl } from '@/lib/ring-config-core'

// Generates localized metadata for the store page, including canonical URLs and dynamic variables
export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>
}): Promise<Metadata> {
  // Destructure the "locale" parameter from the incoming promise
  const { locale: localeParam } = await params

  // Determine if the locale is supported; fallback to default if not
  const locale = routing.locales.includes(localeParam as Locale)
    ? (localeParam as Locale)
    : routing.defaultLocale

  // Set the request locale for SSR and client hydration
  setRequestLocale(locale)

  const base = getSiteBaseUrl()

  return buildLocalizedMetadata({
    locale,
    path: 'store',
    variables: { count: '20' },
    pathname: '/store',
    canonicalUrl: `${base}${ROUTES.STORE(locale)}`,
  })
}

// TODO: In Next 13.4+ with React 19/Next 16, you can use `generateStaticParams` or route segment configs 
// to statically type and validate route params on the server side, reducing need for fallback logic here.

export default async function StorePage({ params }: { params: Promise<{ locale: Locale }> }) {
  // Await the params to get the current locale
  const { locale } = await params

  // Validate locale against supported locales; fallback to default locale if invalid
  const validLocale = routing.locales.includes(locale as Locale) ? locale : routing.defaultLocale

  // Set the request locale for SSR and client hydration
  setRequestLocale(validLocale)

  // One client reference. StoreWrapper and StorePageClient are children of
  // StoreScreen, which the locale shell already evaluates.
  return <StoreScreen locale={validLocale} />
}
