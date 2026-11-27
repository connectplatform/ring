import type { Metadata } from 'next'
import type { Locale } from '@/i18n/shared'
import { routing } from '@/i18n/routing'
import { setRequestLocale } from 'next-intl/server'
import { buildLocalizedMetadata } from '@/lib/seo-metadata'
import { connection } from 'next/server'
import { redirect } from 'next/navigation'
import { auth } from '@/auth'
import { ROUTES } from '@/constants/routes'
import MyOrdersClient from './my-orders-client'

// This async function generates metadata for the orders page based on the current locale.
// It expects a `params` prop containing (a Promise of) an object with a `locale` key.
// The function extracts the locale parameter, validates it against supported locales,
// and falls back to the default if it's not valid. It then sets the request locale 
// for the server-side (i18n) context, and returns the SEO metadata.
export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>
}): Promise<Metadata> {
  // Await and destructure the locale param from the `params` Promise.
  const { locale: localeParam } = await params

  // Check if localeParam is one of the supported locales.
  // If not, use the default locale.
  const locale = routing.locales.includes(localeParam as Locale)
    ? (localeParam as Locale)
    : routing.defaultLocale

  // Set the active locale context for this server request (for next-intl).
  setRequestLocale(locale)

  // Build and return localized metadata for SEO purposes.
  // The path and pathname stay fixed. Robots are set to not index or follow.
  return buildLocalizedMetadata({
    locale,
    path: 'store.orders.list',
    pathname: '/store/orders',
    variables: { count: '0' },
    robots: { index: false, follow: false },
  })
}

// Buyer order control panel. Signed-out visitors go to login and come back here.
export default async function MyOrdersPage({
  params,
}: {
  params: Promise<{ locale: Locale }>
}) {
  await connection()
  const { locale: localeParam } = await params
  const locale = routing.locales.includes(localeParam as Locale)
    ? (localeParam as Locale)
    : routing.defaultLocale
  const session = await auth()
  if (!session?.user?.id) {
    redirect(`${ROUTES.LOGIN(locale)}?callbackUrl=${encodeURIComponent(ROUTES.STORE_ORDERS(locale))}`)
  }
  return <MyOrdersClient params={params} />
}
