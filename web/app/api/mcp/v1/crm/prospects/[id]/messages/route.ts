/**
 * MCP bot tool: crm_log_prospect_message
 * POST /api/mcp/v1/crm/prospects/[id]/messages
 * Supports ONLY deliveryMode 'draft' or 'logged'. NEVER triggers SMTP send.
 */
import crypto from 'crypto'
import { withMcpGuard } from '@/app/api/mcp/v1/_lib/guard'
import { mcpError, mcpOk } from '@/app/api/mcp/v1/_lib/respond'
import { getCrmCampaignsStore } from '@/features/crm-campaigns/repositories/store'
import type { CrmProspectMessage, MessageChannel } from '@/features/crm-campaigns/types'
import { checkCrmMcpEnabled, CRM_WRITE_SCOPED, crmMcpError } from '../../../_scope'

export const POST = withMcpGuard(async (request, actor, context) => {
  const disabled = checkCrmMcpEnabled()
  if (disabled) return disabled
  try {
    const params = context ? await context.params : {}
    const id = params.id
    if (!id) return mcpError('Missing prospect id', 400)

    const store = getCrmCampaignsStore()
    const prospect = await store.getProspect(id)
    if (!prospect || prospect.status === 'deleted') {
      return mcpError('Prospect not found', 404)
    }

    const body = (await request.json()) as Partial<CrmProspectMessage>
    const deliveryMode = body.deliveryMode === 'logged' ? 'logged' : 'draft'
    const channel: MessageChannel = (
      ['email', 'website_form', 'linkedin', 'x', 'telegram', 'manual'].includes(String(body.channel || ''))
        ? String(body.channel)
        : prospect.email
          ? 'email'
          : 'website_form'
    ) as MessageChannel

    const now = new Date().toISOString()
    const actorLabel = (actor.email || actor.name || actor.id) || 'mcp-bot'
    const msg: CrmProspectMessage = {
      id: `cmsg_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`,
      prospectId: prospect.id,
      poolId: body.poolId?.trim() || prospect.poolIds[0],
      campaignTag: body.campaignTag?.trim() || undefined,
      domain: prospect.domain,
      channel,
      direction: body.direction === 'inbound' ? 'inbound' : 'outbound',
      deliveryMode,
      status: deliveryMode === 'draft' ? 'draft' : channel === 'website_form' ? 'submitted' : 'sent',
      channelId: body.channelId?.trim() || undefined,
      recipientEmail: body.recipientEmail?.trim().toLowerCase() || prospect.email,
      company: prospect.organization,
      subject: String(body.subject || `Outreach to ${prospect.organization}`).trim(),
      body: String(body.body || '').trim(),
      linklessHtml: body.linklessHtml !== false,
      targetUrl: body.targetUrl?.trim() || prospect.contactFormUrl,
      notes: body.notes?.trim() || undefined,
      sentAt: deliveryMode === 'logged' ? now : undefined,
      createdBy: `mcp:${actorLabel}`,
      updatedBy: `mcp:${actorLabel}`,
      createdAt: now,
      updatedAt: now,
    }

    await store.saveMessage(msg)
    return mcpOk({ item: msg }, 201)
  } catch (err) {
    return crmMcpError(err)
  }
}, CRM_WRITE_SCOPED)
