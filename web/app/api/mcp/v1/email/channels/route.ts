import { loadCrmChannels, validateCrmChannels } from '@/features/email-crm/pipeline/imap/config'
import { CrmChannelService, toPublicMemberChannel } from '@/features/email-crm/services/crm-channel-service'
import { isRecordInScope } from '@/features/email-crm/lib/crm-scope'
import { withMcpGuard } from '@/app/api/mcp/v1/_lib/guard'
import { mcpOk } from '@/app/api/mcp/v1/_lib/respond'
import { EMAIL_READ_SCOPED, mcpCrmScope } from '@/app/api/mcp/v1/email/_scope'

export const GET = withMcpGuard(async (_request, actor) => {
  const scope = mcpCrmScope(actor)

  if (scope.kind === 'owner') {
    // Scoped keys: own channels only, no hosts or logins.
    const rows = await CrmChannelService.list({ ownerUserId: scope.ownerUserId })
    const items = rows
      .filter((r) => isRecordInScope({ ownerUserId: r.ownerUserId, channelId: r.id }, scope))
      .map((r) => {
        const pub = toPublicMemberChannel(r.id, r)
        return {
          id: pub.id,
          name: pub.name,
          flow: pub.flow,
          enabled: pub.enabled,
          ownerUserId: pub.ownerUserId,
          autoDraft: pub.ai.autoDraft,
          billingPaused: Boolean(pub.status.billingPaused),
        }
      })
    return mcpOk({ items })
  }

  const channels = loadCrmChannels()
  const validation = validateCrmChannels(channels)
  const members = (await CrmChannelService.list()).map((r) => toPublicMemberChannel(r.id, r))

  return mcpOk({
    items: [
      ...channels.map((ch) => ({
        id: ch.id,
        name: ch.name,
        flow: ch.flow,
        ownerUserId: null,
        mailbox: ch.config.mailbox,
        imapHost: ch.config.host,
        imapUser: ch.config.user,
        smtpHost: ch.config.smtp.host,
        smtpUser: ch.config.smtp.auth.user,
        hasImapPassword: Boolean(ch.config.password),
        hasSmtpPassword: Boolean(ch.config.smtp.auth.pass),
      })),
      ...members.map((m) => ({
        id: m.id,
        name: m.name,
        flow: m.flow,
        ownerUserId: m.ownerUserId,
        enabled: m.enabled,
        mailbox: m.mailbox,
        imapHost: m.imapHost,
        imapUser: m.imapUser,
        smtpHost: m.smtpHost,
        smtpUser: m.smtpUser,
        hasImapPassword: m.hasImapPassword,
        hasSmtpPassword: m.hasSmtpPassword,
        billingPaused: Boolean(m.status.billingPaused),
      })),
    ],
    validation,
  })
}, EMAIL_READ_SCOPED)
