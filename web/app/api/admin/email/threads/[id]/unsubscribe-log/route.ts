import { NextRequest, NextResponse, connection } from 'next/server'
import { requireCrmScope } from '@/features/email-crm/lib/admin-auth'
import { crmAuthErrorResponse, crmNotFound, loadThreadInScope } from '@/features/email-crm/lib/crm-route-helpers'
import { EmailThreadService } from '@/features/email-crm/services/email-thread-service'

/** Human-only: log that an admin requested unsubscribe (no HTTP click). */
export async function POST(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  await connection()
  const authResult = await requireCrmScope()
  if ('error' in authResult) return crmAuthErrorResponse(authResult)

  const { id } = await params
  if (!(await loadThreadInScope(id, authResult.scope))) return crmNotFound('Thread not found')
  const by =
    authResult.session?.user?.email ||
    authResult.session?.user?.id ||
    'admin'
  const thread = await EmailThreadService.logUnsubscribeRequest(id, String(by))
  if (!thread) {
    return NextResponse.json(
      { error: 'Thread not found or missing unsubscribeUrl' },
      { status: 404 }
    )
  }
  return NextResponse.json({ thread })
}
