import { NextRequest, NextResponse, connection } from 'next/server'
import { requireCrmScope } from '@/features/email-crm/lib/admin-auth'
import { channelErrorResponse, crmAuthErrorResponse, crmNotFound } from '@/features/email-crm/lib/crm-route-helpers'
import { isRecordInScope } from '@/features/email-crm/lib/crm-scope'
import { CrmChannelService, toPublicMemberChannel } from '@/features/email-crm/services/crm-channel-service'

type Ctx = { params: Promise<{ id: string }> }

async function loadInScope(id: string, scope: Parameters<typeof isRecordInScope>[1]) {
  const row = await CrmChannelService.get(id)
  if (!row) return null
  return isRecordInScope({ ownerUserId: row.ownerUserId, channelId: row.id }, scope) ? row : null
}

/** PATCH: update mailbox or AI consultant settings. Blank passwords keep the stored ones. */
export async function PATCH(req: NextRequest, { params }: Ctx) {
  await connection()
  const authResult = await requireCrmScope()
  if ('error' in authResult) return crmAuthErrorResponse(authResult)

  const { id } = await params
  if (!(await loadInScope(id, authResult.scope))) return crmNotFound('Channel not found')

  const body = await req.json().catch(() => null)
  if (!body || typeof body !== 'object') return NextResponse.json({ error: 'Invalid body' }, { status: 400 })

  try {
    const updated = await CrmChannelService.update(id, {
      name: body.name,
      flow: body.flow,
      enabled: body.enabled,
      imap: body.imap,
      smtp: body.smtp,
      ai: body.ai,
    })
    if (!updated) return crmNotFound('Channel not found')
    return NextResponse.json({ channel: toPublicMemberChannel(updated.id, updated) })
  } catch (err) {
    return channelErrorResponse(err)
  }
}

/** DELETE: disconnect. Disables the channel and wipes secrets; threads stay. */
export async function DELETE(_req: NextRequest, { params }: Ctx) {
  await connection()
  const authResult = await requireCrmScope()
  if ('error' in authResult) return crmAuthErrorResponse(authResult)

  const { id } = await params
  if (!(await loadInScope(id, authResult.scope))) return crmNotFound('Channel not found')
  await CrmChannelService.disable(id)
  return NextResponse.json({ success: true })
}
