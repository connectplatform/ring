import { NextRequest, NextResponse, connection } from 'next/server'
import { requireCrmScope } from '@/features/email-crm/lib/admin-auth'
import { crmAuthErrorResponse, crmNotFound } from '@/features/email-crm/lib/crm-route-helpers'
import { McpKeyService } from '@/features/email-crm/services/mcp-key-service'

/** DELETE: revoke an agent key (owner, or platform admin). */
export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  await connection()
  const authResult = await requireCrmScope()
  if ('error' in authResult) return crmAuthErrorResponse(authResult)

  const { id } = await params
  const key = await McpKeyService.get(id)
  if (!key) return crmNotFound('Key not found')
  if (authResult.scope.kind === 'owner' && key.ownerUserId !== authResult.scope.ownerUserId) {
    return crmNotFound('Key not found')
  }
  await McpKeyService.revoke(id)
  return NextResponse.json({ success: true })
}
