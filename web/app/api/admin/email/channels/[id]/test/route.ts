import { NextRequest, NextResponse, connection } from 'next/server'
import { requireCrmScope } from '@/features/email-crm/lib/admin-auth'
import { crmAuthErrorResponse, crmNotFound } from '@/features/email-crm/lib/crm-route-helpers'
import { isRecordInScope } from '@/features/email-crm/lib/crm-scope'
import { CrmChannelService, toResolvedMemberChannel } from '@/features/email-crm/services/crm-channel-service'
import { testMemberChannelConnection } from '@/features/email-crm/services/crm-connection-test'
import { rateLimit } from '@/lib/rate-limit'

/** POST: test IMAP and SMTP login for a member mailbox (SSRF-guarded, rate limited). */
export async function POST(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  await connection()
  const authResult = await requireCrmScope()
  if ('error' in authResult) return crmAuthErrorResponse(authResult)

  const { id } = await params
  const row = await CrmChannelService.get(id)
  if (!row || !isRecordInScope({ ownerUserId: row.ownerUserId, channelId: row.id }, authResult.scope)) {
    return crmNotFound('Channel not found')
  }

  const limited = rateLimit(`email-crm-test:${authResult.session.user.id}`, 6, 10 * 60 * 1000)
  if (!limited.ok) {
    return NextResponse.json({ error: 'Too many connection tests, try again later' }, { status: 429 })
  }

  const result = await testMemberChannelConnection(toResolvedMemberChannel(row.id, row))
  await CrmChannelService.patchStatus(id, {
    lastError: result.imap.ok && result.smtp.ok ? null : result.imap.error || result.smtp.error || null,
  })
  return NextResponse.json(result)
}
