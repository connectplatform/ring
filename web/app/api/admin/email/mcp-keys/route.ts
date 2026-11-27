import { NextRequest, NextResponse, connection } from 'next/server'
import { requireCrmScope } from '@/features/email-crm/lib/admin-auth'
import { crmAuthErrorResponse } from '@/features/email-crm/lib/crm-route-helpers'
import { McpKeyService, toPublicMcpKey } from '@/features/email-crm/services/mcp-key-service'
import { CrmChannelService } from '@/features/email-crm/services/crm-channel-service'

/** GET: agent (ring-mcp) keys. Member: own keys. Admin: all member keys. Never the token. */
export async function GET() {
  await connection()
  const authResult = await requireCrmScope()
  if ('error' in authResult) return crmAuthErrorResponse(authResult)
  const ownerUserId = authResult.scope.kind === 'owner' ? authResult.scope.ownerUserId : undefined
  const keys = (await McpKeyService.list(ownerUserId)).map((k) => toPublicMcpKey(k.id, k))
  return NextResponse.json({ keys })
}

/**
 * POST: create a member agent key bound to the caller (one owner), optionally
 * to some of the caller's channels. The token is returned ONCE.
 */
export async function POST(req: NextRequest) {
  await connection()
  const authResult = await requireCrmScope()
  if ('error' in authResult) return crmAuthErrorResponse(authResult)
  if (authResult.scope.kind !== 'owner') {
    // Platform agents use RING_MCP_ACCESS_KEY; member keys are self-serve.
    return NextResponse.json(
      { error: 'Platform agents use RING_MCP_ACCESS_KEY; member keys are created by members' },
      { status: 400 },
    )
  }
  const ownerUserId = authResult.scope.ownerUserId

  const body = await req.json().catch(() => ({}))
  const requested: string[] = Array.isArray(body?.channelIds) ? body.channelIds.map(String) : []
  if (requested.length > 0) {
    const own = new Set((await CrmChannelService.list({ ownerUserId })).map((c) => c.id))
    if (requested.some((id) => !own.has(id))) {
      return NextResponse.json({ error: 'Unknown channel' }, { status: 400 })
    }
  }

  try {
    const { key, token } = await McpKeyService.create({
      ownerUserId,
      createdBy: authResult.session.user.id,
      label: typeof body?.label === 'string' ? body.label : 'Agent key',
      channelIds: requested,
      // Phase 1 issues read keys only; draft scope arrives with agent drafts (phase 3).
      scopes: ['email:read'],
    })
    return NextResponse.json({ key, token }, { status: 201 })
  } catch (err) {
    return NextResponse.json({ error: (err as Error).message }, { status: 409 })
  }
}
