import { Metadata } from 'next'
import { redirect } from 'next/navigation'
import { auth } from '@/auth'
import type { Locale } from '@/i18n/shared'
import { routing } from '@/i18n/routing'
import { ROUTES } from '@/constants/routes'
import { getTranslations, setRequestLocale } from 'next-intl/server'
import AdminWrapper from '@/components/wrappers/admin-wrapper'
import { connection } from 'next/server'
import { buildModulesAdminLabels } from '@/features/admin/admin-labels'
import { isPlatformAdmin } from '@/features/auth/user-role'
import { AdminEntitiesDashboardClient } from '@/features/admin/entities/admin-entities-dashboard-client'
import { listAdminEntities } from '@/app/_actions/admin-entities'
import { ADMIN_ENTITIES_PAGE_SIZE } from '@/features/admin/entities/services/admin-list-entities'

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>
}): Promise<Metadata> {
  await connection()
  const { locale } = await params
  const validLocale: Locale = routing.locales.includes(locale as Locale)
    ? (locale as Locale)
    : (routing.defaultLocale as Locale)
  const t = await getTranslations({ locale: validLocale, namespace: 'modules.admin' })

  return {
    title: `${t('entitiesAdmin.dashboardTitle')} | Admin`,
    description: t('entitiesAdmin.dashboardDescription'),
  }
}

export default async function AdminEntitiesPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>
  searchParams: Promise<{ tab?: string }>
}) {
  await connection()
  await searchParams

  const { locale } = await params
  const validLocale: Locale = routing.locales.includes(locale as Locale)
    ? (locale as Locale)
    : (routing.defaultLocale as Locale)
  setRequestLocale(validLocale)
  const t = await getTranslations('modules.admin')

  const session = await auth()

  if (!session?.user) {
    redirect(
      `${ROUTES.LOGIN(validLocale)}?callbackUrl=${encodeURIComponent(ROUTES.ADMIN_ENTITIES(validLocale))}`,
    )
  }

  if (!isPlatformAdmin(session.user.role)) {
    redirect(ROUTES.UNAUTHORIZED(validLocale))
  }

  const initial = await listAdminEntities({
    limit: ADMIN_ENTITIES_PAGE_SIZE,
    offset: 0,
    filters: {},
  })
  const adminLabels = buildModulesAdminLabels(t)

  return (
    <AdminWrapper
      locale={validLocale}
      pageContext="entities"
      labels={adminLabels}
      showRightRail={false}
    >
      <AdminEntitiesDashboardClient
        initial={initial}
        locale={validLocale}
      />
    </AdminWrapper>
  )
}
