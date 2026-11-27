import { NextRequest, NextResponse, connection } from 'next/server'
import { requireCrmScope } from '@/features/email-crm/lib/admin-auth'
import { crmAuthErrorResponse, crmNotFound, loadDraftInScope } from '@/features/email-crm/lib/crm-route-helpers'
import { getEmailDraftService } from '@/features/email-crm/pipeline/drafts/draft-service'

// Approve a draft (human only; members may approve their own drafts).
export async function POST(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  await connection()

  const authResult = await requireCrmScope()
  if ('error' in authResult) return crmAuthErrorResponse(authResult)

  const { id } = await params
  const existing = await loadDraftInScope(id, authResult.scope)
  if (!existing) return crmNotFound('Draft not found')

  const draft = await getEmailDraftService().approveDraft(id, authResult.session.user.id)
  return NextResponse.json({ draft })
}
