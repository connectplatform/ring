import { connection } from 'next/server'
import { notFound } from 'next/navigation'
import { auth } from '@/auth'
import { isPlatformAdmin } from '@/features/auth/user-role'
import { CrmAdminShell } from '@/features/admin/crm/crm-admin-shell'
import { isCrmCampaignsEnabled } from '@/lib/ring-config-core'
import { ProspectsAdminClient } from '@/features/crm-campaigns/components/prospects-admin-client'

/**
 * CRM Prospects & Campaign Pools admin (platform admins only).
 * Hidden/disabled when crmCampaigns.enabled is false.
 */
export default async function CrmProspectsPage() {
  await connection()
  const session = await auth()
  if (!isPlatformAdmin(session?.user?.role as string | undefined)) notFound()
  if (!isCrmCampaignsEnabled()) notFound()
  return (
    <CrmAdminShell pageContext="crm-prospects">
      <ProspectsAdminClient />
    </CrmAdminShell>
  )
}
