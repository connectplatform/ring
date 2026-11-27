import { connection } from 'next/server'
import { auth } from '@/auth'
import { isPlatformAdmin } from '@/features/auth/user-role'
import { CrmAdminShell } from '@/features/admin/crm/crm-admin-shell'
import { CrmSettingsClient, type CrmSettingsAccess } from '@/features/admin/crm/crm-settings-client'

/**
 * AI CRM settings: mailbox connection + AI consultant + billing + agent keys.
 * Membership feature (same entitlement as the vendor store gate).
 */
export default async function CrmSettingsPage() {
  await connection()
  const session = await auth()
  const role = session?.user?.role as string | undefined
  const admin = isPlatformAdmin(role)

  const [{ memberChannelsEnabled }, { getMembershipEntitlement }] = await Promise.all([
    import('@/features/email-crm/services/crm-channel-service'),
    import('@/features/membership/services/membership-entitlement'),
  ])
  const enabled = memberChannelsEnabled()
  const entitlement =
    session?.user?.id && !admin ? await getMembershipEntitlement(session.user.id, role) : null

  const access: CrmSettingsAccess = !enabled
    ? 'feature_disabled'
    : admin || entitlement?.entitled
      ? 'ok'
      : 'membership_required'

  return (
    <CrmAdminShell pageContext="crm-settings">
      <CrmSettingsClient access={access} isPlatformAdmin={admin} />
    </CrmAdminShell>
  )
}
