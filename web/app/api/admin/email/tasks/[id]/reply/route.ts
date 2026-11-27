import { NextRequest, NextResponse, connection } from 'next/server'
import { requireCrmScope } from '@/features/email-crm/lib/admin-auth'
import { crmAuthErrorResponse, crmNotFound, loadTaskInScope } from '@/features/email-crm/lib/crm-route-helpers'
import { resolveReplySmtp } from '@/features/email-crm/services/email-send-orchestrator'
import { MemberSmtpUnavailableError } from '@/features/email-crm/lib/send-channel'
import { EmailThreadService } from '@/features/email-crm/services/email-thread-service'
import { EmailMessageService } from '@/features/email-crm/services/email-message-service'
import { getEmailSender } from '@/features/email-crm/pipeline/smtp'
import { logger } from '@/lib/logger'

/**
 * POST /api/admin/email/tasks/[id]/reply
 * Operator email reply from CRM task widget (manual, not AI draft).
 */
export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  await connection()
  const authResult = await requireCrmScope()
  if ('error' in authResult) return crmAuthErrorResponse(authResult)

  const { id } = await params
  const body = await req.json().catch(() => ({}))
  const text = typeof body?.text === 'string' ? body.text.trim() : ''
  if (!text) {
    return NextResponse.json({ error: 'Reply text required' }, { status: 400 })
  }

  const task = await loadTaskInScope(id, authResult.scope)
  if (!task) return crmNotFound('Task not found')

  const threadId = task.threadId
  const thread = await EmailThreadService.getThread(threadId)

  // Owner or platform admin; the reply always leaves from the thread's own mailbox.

  if (thread?.preferChat) {
    return NextResponse.json({
      success: false,
      skipped: true,
      reason: 'prefer_chat',
      notice:
        'Client is using in-app support chat for this request; email reply was not sent.',
      supportConversationId: thread.supportConversationId ?? null,
    })
  }

  const toEmail =
    (typeof body?.toEmail === 'string' && body.toEmail.trim()) ||
    thread?.fromEmail ||
    ''
  if (!toEmail) {
    return NextResponse.json({ error: 'Recipient email required' }, { status: 400 })
  }

  const subject =
    (typeof body?.subject === 'string' && body.subject.trim()) ||
    thread?.subject ||
    task.title ||
    'Re: your inquiry'

  try {
    // Thread's own channel SMTP (member threads never use the platform mailbox).
    // Member threads ignore a requested channel: only the thread's mailbox is used.
    const smtpConfig = await resolveReplySmtp(
      thread,
      thread?.ownerUserId ? thread.channelId : body?.channelId,
    )

    const { messageId } = await getEmailSender().sendReply({
      to: toEmail,
      subject,
      text,
      threadId,
      smtpConfig,
    })

    await EmailMessageService.upsertOutboundMessage({
      messageId,
      threadId,
      toEmail,
      subject,
      bodyText: text,
      ownerUserId: thread?.ownerUserId ?? null,
      channelId: thread?.channelId ?? null,
      sentByUserId: authResult.session.user.id,
    })

    await EmailThreadService.upsertThread(threadId, {
      subject,
      fromEmail: toEmail,
      status: 'waiting',
      messageCount: 1,
      lastMessageAt: new Date().toISOString(),
    })

    logger.info('[CRM Task Reply] Operator email sent', {
      taskId: id,
      threadId,
      messageId,
      actorUserId: authResult.session.user.id,
      ownerUserId: thread?.ownerUserId ?? null,
    })

    return NextResponse.json({ success: true, messageId })
  } catch (err) {
    if (err instanceof MemberSmtpUnavailableError || (err as Error)?.name === 'MailHostRejectedError') {
      return NextResponse.json({ error: (err as Error).message, code: 'smtp_unavailable' }, { status: 409 })
    }
    const message = err instanceof Error ? err.message : 'Send failed'
    logger.error('[CRM Task Reply] Send failed', { taskId: id, error: message })
    return NextResponse.json({ error: message }, { status: 500 })
  }
}
