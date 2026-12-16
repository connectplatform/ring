import { Metadata } from 'next'
import { notFound, redirect } from 'next/navigation'
import { auth } from '@/auth'
import type { Locale } from '@/i18n/shared'
import { routing } from '@/i18n/routing'
import { ROUTES } from '@/constants/routes'
import { getTranslations, setRequestLocale } from 'next-intl/server'
import AdminWrapper from '@/components/wrappers/admin-wrapper'
import { connection } from 'next/server'
import { buildModulesAdminLabels } from '@/features/admin/admin-labels'
import { isPlatformAdmin } from '@/features/auth/user-role'
import { getAdminEntityForPage } from '@/app/_actions/admin-entities'
import { AdminEntityForm } from '@/features/admin/entities/admin-entity-form'

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string; id: string }>
}): Promise<Metadata> {
  await connection()
  const { locale } = await params
  const validLocale: Locale = routing.locales.includes(locale as Locale)
    ? (locale as Locale)
    : (routing.defaultLocale as Locale)
  const t = await getTranslations({ locale: validLocale, namespace: 'modules.admin' })

  return {
    title: `${t('entitiesAdmin.formEdit')} | Admin`,
    description: t('entitiesAdmin.dashboardDescription'),
  }
}

export default async function AdminEntityEditPage({
  params,
}: {
  params: Promise<{ locale: string; id: string }>
}) {
  await connection()

  const { locale: localeParam, id } = await params
  const validLocale: Locale = routing.locales.includes(localeParam as Locale)
    ? (localeParam as Locale)
    : (routing.defaultLocale as Locale)
  setRequestLocale(validLocale)
  const t = await getTranslations('modules.admin')

  const session = await auth()

  if (!session?.user) {
    redirect(
      `${ROUTES.LOGIN(validLocale)}?callbackUrl=${encodeURIComponent(ROUTES.ADMIN_ENTITY_EDIT(id, validLocale))}`,
    )
  }

  if (!isPlatformAdmin(session.user.role)) {
    redirect(ROUTES.UNAUTHORIZED(validLocale))
  }

  const detail = await getAdminEntityForPage(id)
  if (!detail.entity) {
    notFound()
  }

  const adminLabels = buildModulesAdminLabels(t)

  return (
    <AdminWrapper
      locale={validLocale}
      pageContext="entities"
      labels={adminLabels}
      showRightRail={false}
    >
      <AdminEntityForm
        mode="edit"
        locale={validLocale}
        initial={{
          entity: detail.entity,
          owner: detail.owner,
          representatives: detail.representatives.map((entry) => ({
            userId: entry.user.id,
            role: entry.role === 'OWNER' ? 'ADMIN' : entry.role,
            user: entry.user,
          })),
          parentName: detail.parent?.name ?? null,
        }}
      />
    </AdminWrapper>
  )
}
