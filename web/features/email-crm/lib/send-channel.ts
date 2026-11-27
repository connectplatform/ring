/**
 * Pick the SMTP for a reply (pure).
 *
 * The reply goes out from the thread's own channel. A member-owned thread must
 * use its member channel SMTP and never falls back to the platform mailbox.
 * Platform threads keep the historic fallback to the primary channel.
 */

import type { EmailConfig, ResolvedCrmChannel } from '@/features/email-crm/pipeline/imap/config'

export class MemberSmtpUnavailableError extends Error {
  constructor(message = 'This mailbox has no working SMTP connection. Reconnect it in AI CRM settings.') {
    super(message)
    this.name = 'MemberSmtpUnavailableError'
  }
}

export function selectReplySmtp(params: {
  thread: { ownerUserId?: string | null; channelId?: string | null } | null
  channel: ResolvedCrmChannel | null
  primary: () => EmailConfig['smtp']
}): { smtp: EmailConfig['smtp']; channelId: string | null } {
  const ownerUserId = params.thread?.ownerUserId ?? null
  const channel = params.channel
  if (ownerUserId) {
    if (
      !channel ||
      (channel.ownerUserId ?? null) !== ownerUserId ||
      !channel.config.smtp.host ||
      !channel.config.smtp.auth.pass
    ) {
      throw new MemberSmtpUnavailableError()
    }
    return { smtp: channel.config.smtp, channelId: channel.id }
  }
  if (channel && channel.ownerUserId) {
    // Platform thread must never borrow a member mailbox.
    return { smtp: params.primary(), channelId: null }
  }
  return { smtp: channel?.config.smtp || params.primary(), channelId: channel?.id ?? null }
}
