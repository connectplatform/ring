import { NextResponse, connection } from 'next/server'
import { requireCrmScope } from '@/features/email-crm/lib/admin-auth'
import { crmAuthErrorResponse } from '@/features/email-crm/lib/crm-route-helpers'
import { scopeFilter } from '@/features/email-crm/lib/crm-scope'
import { getEmailDraftService } from '@/features/email-crm/pipeline/drafts/draft-service'

// Pending drafts in the caller's scope (platform admin: all; member: own).
export async function GET() {
  await connection()

  const authResult = await requireCrmScope()
  if ('error' in authResult) return crmAuthErrorResponse(authResult)

  // Owner filter runs in SQL, not after a fixed-size fetch.
  const drafts = await getEmailDraftService().getPendingDrafts(100, scopeFilter(authResult.scope))
  return NextResponse.json({ drafts })
}
