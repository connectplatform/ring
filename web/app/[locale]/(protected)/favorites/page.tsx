import type { Metadata } from 'next'
import { setRequestLocale } from 'next-intl/server'
import { connection } from 'next/server'
import { auth } from '@/auth'
import { routing } from '@/i18n/routing'
import type { Locale } from '@/i18n/shared'
import { buildLocalizedMetadata } from '@/lib/seo-metadata'
import { ROUTES } from '@/constants/routes'
import { localizedRedirect } from '@/lib/i18n-server-redirect'
import RingRightRailLayout from '@/components/layout/ring-right-rail-layout'
import { DavinciCenterPane } from '@/components/layout/davinci-center-pane'
import { FavoritesLibrary } from '@/features/favorites/favorites-library'
import { loadFavoritesLibrary } from '@/features/favorites/load-favorites-library'

interface FavoritesPageProps {
  params: Promise<{ locale: string }>
}

export async function generateMetadata({ params }: FavoritesPageProps): Promise<Metadata> {
  const { locale: localeParam } = await params
  const locale = routing.locales.includes(localeParam as Locale)
    ? (localeParam as Locale)
    : routing.defaultLocale
  setRequestLocale(locale)
  return buildLocalizedMetadata({
    locale,
    path: 'favorites',
    pathname: '/favorites',
    robots: { index: false, follow: false },
  })
}

export default async function FavoritesPage({ params }: FavoritesPageProps) {
  await connection()
  const { locale: localeParam } = await params
  const locale: Locale = routing.locales.includes(localeParam as Locale)
    ? (localeParam as Locale)
    : routing.defaultLocale
  setRequestLocale(locale)

  const session = await auth()
  if (!session?.user?.id) {
    localizedRedirect({
      locale,
      href: '/login',
      query: { callbackUrl: ROUTES.FAVORITES(locale) },
    })
  }

  const items = await loadFavoritesLibrary(session.user.id, locale)

  return (
    <RingRightRailLayout showRightRail={false} flushCenterPane>
      <DavinciCenterPane>
        <FavoritesLibrary items={items} locale={locale} />
      </DavinciCenterPane>
    </RingRightRailLayout>
  )
}
