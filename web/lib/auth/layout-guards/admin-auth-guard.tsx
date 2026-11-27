import { auth } from '@/auth'
import { hasMemberPrivileges, isPlatformAdmin } from '@/features/auth/user-role'
import { localizedRedirect } from '@/lib/i18n-server-redirect'
import { connection } from 'next/server'
import { headers } from 'next/headers'
import type { Locale } from '@/i18n/shared'

interface AdminAuthGuardProps {
  locale: Locale
  children: React.ReactNode
}

function isVendorStoreEditor(pathname: string): boolean {
  return /\/admin\/store\/(settings|promotions)\/?$/.test(pathname)
}

/** Member AI CRM pages (own mailbox data only; APIs enforce the owner scope). */
function isMemberCrmPath(pathname: string): boolean {
  return /\/admin\/crm\/(inbox|drafts|contacts|tasks|settings)(\/|$)/.test(pathname)
}

function isMemberCrmSettings(pathname: string): boolean {
  return /\/admin\/(crm\/settings|email-crm)(\/|$)/.test(pathname)
}

/**
 * Platform admin, plus vendor operators on store settings and promotions,
 * plus members with an active membership on their AI CRM pages.
 */
export async function AdminAuthGuard({ locale, children }: AdminAuthGuardProps) {
  await connection()

  const session = await auth()
  if (!session?.user?.id) {
    localizedRedirect({ locale, href: '/login' })
  }

  if (!isPlatformAdmin(session.user.role)) {
    const pathname = (await headers()).get('x-pathname') || ''
    if (isMemberCrmPath(pathname) || isMemberCrmSettings(pathname)) {
      const role = session.user.role as string | undefined
      if (!hasMemberPrivileges(role)) {
        localizedRedirect({ locale, href: '/unauthorized' })
      }
      // Settings always opens for member+ (it explains how to activate membership);
      // the working CRM pages need the same entitlement as the vendor store gate.
      if (!isMemberCrmSettings(pathname)) {
        const { getMembershipEntitlement } = await import(
          '@/features/membership/services/membership-entitlement'
        )
        const entitlement = await getMembershipEntitlement(session.user.id, role)
        if (!entitlement.entitled) {
          localizedRedirect({ locale, href: '/admin/crm/settings' })
        }
      }
      return <>{children}</>
    }
    if (!isVendorStoreEditor(pathname)) {
      localizedRedirect({ locale, href: '/unauthorized' })
    }
    const { getVendorEntity } = await import('@/features/entities/services/vendor-entity')
    const vendor = await getVendorEntity(session.user.id)
    if (!vendor?.id) {
      localizedRedirect({ locale, href: '/unauthorized' })
    }
  }

  return <>{children}</>
}
