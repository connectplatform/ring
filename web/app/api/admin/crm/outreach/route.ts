import crypto from 'crypto'
import { NextRequest, NextResponse } from 'next/server'
import { crmRouteError, requireCrmCampaignsAdmin } from '@/features/crm-campaigns/lib/admin-route'
import { getCrmCampaignsStore } from '@/features/crm-campaigns/repositories/store'
import { checkLinklessGuardrails } from '@/features/crm-campaigns/services/linkless-guardrails'
import { listAvailableOutreachChannels } from '@/features/crm-campaigns/services/outreach-mailer'
import type { CrmProspectMessage, MessageChannel, MessageStatus } from '@/features/crm-campaigns/types'

export async function GET(request: NextRequest) {
  const gate = await requireCrmCampaignsAdmin()
  if (!gate.ok) return gate.response!
  try {
    const sp = request.nextUrl.searchParams
    const statusParam = sp.get('status')
    const status = statusParam && statusParam !== 'all' ? (statusParam as MessageStatus) : undefined
    const limit = Math.min(500, Math.max(1, Number(sp.get('limit') || '150') || 150))
    const offset = Math.max(0, Number(sp.get('offset') || '0') || 0)

    const { items, total } = await getCrmCampaignsStore().listMessages({
      prospectId: sp.get('prospectId') || undefined,
      poolId: sp.get('poolId') || undefined,
      campaignTag: sp.get('campaignTag') || undefined,
      status,
      channel: (sp.get('channel') as MessageChannel | null) || undefined,
      channelId: sp.get('channelId') || undefined,
      direction: (sp.get('direction') as 'outbound' | 'inbound' | null) || 'outbound',
      limit,
      offset,
    })

    const enriched = items.map((m) => ({
      ...m,
      guardrails: checkLinklessGuardrails({
        recipientEmail: m.recipientEmail,
        subject: m.subject,
        body: m.body,
        linklessHtml: m.linklessHtml,
      }),
    }))

    return NextResponse.json({
      items: enriched,
      total,
      limit,
      offset,
      channels: listAvailableOutreachChannels(),
    })
  } catch (err) {
    return crmRouteError(err)
  }
}

export async function POST(request: NextRequest) {
  const gate = await requireCrmCampaignsAdmin()
  if (!gate.ok) return gate.response!
  try {
    const body = (await request.json()) as Partial<CrmProspectMessage>
    const subject = String(body.subject || '').trim()
    const textBody = String(body.body || '').trim()
    if (!subject && !textBody) {
      return NextResponse.json({ error: 'subject or body is required' }, { status: 400 })
    }

    const now = new Date().toISOString()
    const allowedInitial: MessageStatus[] = ['draft', 'queued', 'held']
    const status: MessageStatus =
      body.status && allowedInitial.includes(body.status) ? body.status : 'draft'

    const msg: CrmProspectMessage = {
      id: `cmsg_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`,
      prospectId: body.prospectId?.trim() || undefined,
      poolId: body.poolId?.trim() || undefined,
      campaignTag: body.campaignTag?.trim() || undefined,
      domain: body.domain?.trim().toLowerCase() || undefined,
      channel: body.channel || 'email',
      direction: 'outbound',
      deliveryMode: 'draft',
      status,
      channelId: body.channelId?.trim() || undefined,
      fromDisplayName: body.fromDisplayName?.trim() || undefined,
      fromEmail: body.fromEmail?.trim().toLowerCase() || undefined,
      recipientEmail: body.recipientEmail?.trim().toLowerCase() || undefined,
      company: body.company?.trim() || undefined,
      subject,
      body: textBody,
      linklessHtml: body.linklessHtml !== false,
      targetUrl: body.targetUrl?.trim() || undefined,
      variant: body.variant?.trim() || undefined,
      batch: body.batch?.trim() || undefined,
      notes: body.notes?.trim() || undefined,
      createdBy: gate.adminId,
      updatedBy: gate.adminId,
      createdAt: now,
      updatedAt: now,
    }

    await getCrmCampaignsStore().saveMessage(msg)
    return NextResponse.json(
      {
        item: msg,
        guardrails: checkLinklessGuardrails({
          recipientEmail: msg.recipientEmail,
          subject: msg.subject,
          body: msg.body,
          linklessHtml: msg.linklessHtml,
        }),
      },
      { status: 201 }
    )
  } catch (err) {
    return crmRouteError(err)
  }
}
