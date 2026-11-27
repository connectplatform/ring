import { NextRequest, NextResponse, connection } from 'next/server'
import { requireCrmScope } from '@/features/email-crm/lib/admin-auth'
import { crmAuthErrorResponse, crmNotFound, loadDraftInScope } from '@/features/email-crm/lib/crm-route-helpers'
import { EmailThreadService } from '@/features/email-crm/services/email-thread-service'
import { sendDraftReply } from '@/features/email-crm/services/email-send-orchestrator'
import { MemberSmtpUnavailableError } from '@/features/email-crm/lib/send-channel'

// POST: send a draft from the thread's own channel SMTP.
export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  await connection()

  const authResult = await requireCrmScope()
  if ('error' in authResult) return crmAuthErrorResponse(authResult)

  const body = await req.json().catch(() => ({}))
  const { id } = await params

  const draft = await loadDraftInScope(id, authResult.scope)
  if (!draft) return crmNotFound('Draft not found')

  const thread = await EmailThreadService.getThread(draft.threadId)

  // The owner, or a platform admin, may send. Either way the reply leaves from the
  // thread's own mailbox (send-channel.ts), and the sender id is stored for audit.

  const toEmail = body.toEmail ?? thread?.fromEmail
  const subject = body.subject ?? thread?.subject ?? 'Re: your inquiry'
  if (!toEmail) {
    return NextResponse.json({ error: 'Recipient email required' }, { status: 400 })
  }

  let result: Awaited<ReturnType<typeof sendDraftReply>>
  try {
    result = await sendDraftReply({
      draftId: id,
      toEmail,
      subject,
      threadId: draft.threadId,
      inReplyTo: draft.messageId,
      wasAutoSent: false,
      // The thread's channel: replies leave from the mailbox the mail came in on.
      channelId: thread?.channelId,
      actorUserId: authResult.session.user.id,
    })
  } catch (err) {
    if (err instanceof MemberSmtpUnavailableError || (err as Error)?.name === 'MailHostRejectedError') {
      return NextResponse.json({ error: (err as Error).message, code: 'smtp_unavailable' }, { status: 409 })
    }
    throw err
  }

  if (result.skipped) {
    return NextResponse.json({
      success: false,
      skipped: true,
      reason: result.reason,
      notice: result.notice,
      supportConversationId: thread?.supportConversationId ?? null,
      threadId: draft.threadId,
    })
  }

  return NextResponse.json({ success: true, messageId: result.messageId })
}
