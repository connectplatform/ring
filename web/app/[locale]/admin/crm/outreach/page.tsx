import { connection } from 'next/server'
import { notFound } from 'next/navigation'
import { auth } from '@/auth'
import { isPlatformAdmin } from '@/features/auth/user-role'
import { CrmAdminShell } from '@/features/admin/crm/crm-admin-shell'
import { isCrmCampaignsEnabled } from '@/lib/ring-config-core'
import { OutreachAdminClient } from '@/features/crm-campaigns/components/outreach-admin-client'

/**
 * CRM Outreach Draft Queue & 1:1 Live Editor (platform admins only).
 * Human-confirmed sending only; hidden when crmCampaigns.enabled is false.
 */
export default async function CrmOutreachPage() {
  await connection()
  const session = await auth()
  if (!isPlatformAdmin(session?.user?.role as string | undefined)) notFound()
  if (!isCrmCampaignsEnabled()) notFound()
  return (
    <CrmAdminShell pageContext="crm-outreach">
      <OutreachAdminClient />
    </CrmAdminShell>
  )
}
