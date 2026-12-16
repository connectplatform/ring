import { connection } from 'next/server'
import { notFound } from 'next/navigation'
import { auth } from '@/auth'
import { isPlatformAdmin } from '@/features/auth/user-role'
import { CrmAdminShell } from '@/features/admin/crm/crm-admin-shell'
import { getNewsletterConfig } from '@/features/newsletter/lib/newsletter-runtime-config'
import { NewsletterAdminClient } from '@/features/newsletter/components/newsletter-admin-client'

/**
 * Newsletter subscriptions admin (platform admins only; AdminAuthGuard keeps members out because
 * /admin/crm/subscriptions is not in the member CRM path list). Hidden when newsletter is off.
 */
export default async function CrmSubscriptionsPage() {
  await connection()
  const session = await auth()
  if (!isPlatformAdmin(session?.user?.role as string | undefined)) notFound()
  const config = getNewsletterConfig()
  return (
    <CrmAdminShell pageContext="crm-subscriptions">
      {config.enabled ? (
        <NewsletterAdminClient />
      ) : (
        <p className="text-sm text-muted-foreground">
          Newsletter is off for this platform. Set newsletter.enabled in ring-config and apply migration 061.
        </p>
      )}
    </CrmAdminShell>
  )
}
