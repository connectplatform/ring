import { routing } from '@/i18n/routing'
import type { Locale } from '@/i18n/shared'
import { localizedRedirect } from '@/lib/i18n-server-redirect'

/** Legacy /admin/email-crm(/*) links land on the AI CRM settings page. */
export default async function EmailCrmRedirect({
  params,
}: {
  params: Promise<{ locale: string }>
}) {
  const { locale: raw } = await params
  const locale: Locale = routing.locales.includes(raw as Locale) ? (raw as Locale) : routing.defaultLocale
  localizedRedirect({ locale, href: '/admin/crm/settings' })
}
