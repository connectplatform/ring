import { NextRequest, NextResponse, connection } from 'next/server'
import { requireCrmScope } from '@/features/email-crm/lib/admin-auth'
import { crmAuthErrorResponse, crmNotFound, loadDraftInScope } from '@/features/email-crm/lib/crm-route-helpers'
import { getEmailDraftService } from '@/features/email-crm/pipeline/drafts/draft-service'

// Reject a draft in the caller's scope.
export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  await connection()

  const authResult = await requireCrmScope()
  if ('error' in authResult) return crmAuthErrorResponse(authResult)

  const body = await req.json().catch(() => ({}))
  const { id } = await params
  const existing = await loadDraftInScope(id, authResult.scope)
  if (!existing) return crmNotFound('Draft not found')

  const draft = await getEmailDraftService().rejectDraft(
    id,
    authResult.session.user.id,
    typeof body.reason === 'string' ? body.reason.slice(0, 2000) : undefined
  )
  return NextResponse.json({ draft })
}
