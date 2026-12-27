/**
 * MCP bot tools: crm_list_outreach_queue (GET) & crm_push_outreach_draft (POST)
 * POST ALWAYS forces status='draft' and deliveryMode='draft'. No MCP tool can ever send SMTP.
 */
import crypto from 'crypto'
import { withMcpGuard } from '@/app/api/mcp/v1/_lib/guard'
import { mcpError, mcpOk } from '@/app/api/mcp/v1/_lib/respond'
import { queryInt, queryString } from '@/app/api/mcp/v1/_lib/query'
import { getCrmCampaignsStore } from '@/features/crm-campaigns/repositories/store'
import { checkLinklessGuardrails } from '@/features/crm-campaigns/services/linkless-guardrails'
import type { CrmProspectMessage, MessageStatus } from '@/features/crm-campaigns/types'
import { checkCrmMcpEnabled, CRM_READ_SCOPED, CRM_WRITE_SCOPED, crmMcpError } from '../_scope'

export const GET = withMcpGuard(async (request) => {
  const disabled = checkCrmMcpEnabled()
  if (disabled) return disabled
  try {
    const limit = Math.min(200, Math.max(1, queryInt(request, 'limit', 50) ?? 50))
    const offset = Math.max(0, queryInt(request, 'offset', 0) ?? 0)
    const { items, total } = await getCrmCampaignsStore().listMessages({
      campaignTag: queryString(request, 'campaignTag') || undefined,
      status: (queryString(request, 'status') as MessageStatus | undefined) || undefined,
      channelId: queryString(request, 'channelId') || undefined,
      direction: 'outbound',
      limit,
      offset,
    })
    return mcpOk({ items, total, limit, offset })
  } catch (err) {
    return crmMcpError(err)
  }
}, CRM_READ_SCOPED)

export const POST = withMcpGuard(async (request, actor) => {
  const disabled = checkCrmMcpEnabled()
  if (disabled) return disabled
  try {
    const body = (await request.json()) as Partial<CrmProspectMessage>
    const subject = String(body.subject || '').trim()
    const textBody = String(body.body || '').trim()
    if (!subject || !textBody) {
      return mcpError('subject and body are required', 400)
    }

    const now = new Date().toISOString()
    const actorLabel = (actor.email || actor.name || actor.id) || 'mcp-bot'
    const msg: CrmProspectMessage = {
      id: `cmsg_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`,
      prospectId: body.prospectId?.trim() || undefined,
      poolId: body.poolId?.trim() || undefined,
      campaignTag: body.campaignTag?.trim() || undefined,
      domain: body.domain?.trim().toLowerCase() || undefined,
      channel: 'email',
      direction: 'outbound',
      deliveryMode: 'draft',
      status: 'draft', // Always forced to draft; human reviews & queues in /admin/crm/outreach
      channelId: body.channelId?.trim() || undefined,
      fromDisplayName: body.fromDisplayName?.trim() || undefined,
      fromEmail: body.fromEmail?.trim().toLowerCase() || undefined,
      recipientEmail: body.recipientEmail?.trim().toLowerCase() || undefined,
      company: body.company?.trim() || undefined,
      subject,
      body: textBody,
      linklessHtml: body.linklessHtml !== false,
      variant: body.variant?.trim() || undefined,
      batch: body.batch?.trim() || undefined,
      notes: body.notes?.trim() || undefined,
      createdBy: `mcp:${actorLabel}`,
      updatedBy: `mcp:${actorLabel}`,
      createdAt: now,
      updatedAt: now,
    }

    await getCrmCampaignsStore().saveMessage(msg)
    return mcpOk(
      {
        item: msg,
        guardrails: checkLinklessGuardrails({
          recipientEmail: msg.recipientEmail,
          subject: msg.subject,
          body: msg.body,
          linklessHtml: msg.linklessHtml,
        }),
      },
      201
    )
  } catch (err) {
    return crmMcpError(err)
  }
}, CRM_WRITE_SCOPED)
