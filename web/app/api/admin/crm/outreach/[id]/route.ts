import { NextRequest, NextResponse } from 'next/server'
import { crmRouteError, requireCrmCampaignsAdmin } from '@/features/crm-campaigns/lib/admin-route'
import { getCrmCampaignsStore } from '@/features/crm-campaigns/repositories/store'
import { checkLinklessGuardrails } from '@/features/crm-campaigns/services/linkless-guardrails'
import type { CrmProspectMessage, MessageStatus } from '@/features/crm-campaigns/types'

type RouteCtx = { params: Promise<{ id: string }> }

export async function GET(_request: NextRequest, context: RouteCtx) {
  const gate = await requireCrmCampaignsAdmin()
  if (!gate.ok) return gate.response!
  try {
    const { id } = await context.params
    const msg = await getCrmCampaignsStore().getMessage(id)
    if (!msg || msg.status === 'deleted') {
      return NextResponse.json({ error: 'Outreach message not found' }, { status: 404 })
    }
    return NextResponse.json({
      item: msg,
      guardrails: checkLinklessGuardrails({
        recipientEmail: msg.recipientEmail,
        subject: msg.subject,
        body: msg.body,
        linklessHtml: msg.linklessHtml,
      }),
    })
  } catch (err) {
    return crmRouteError(err)
  }
}

export async function PATCH(request: NextRequest, context: RouteCtx) {
  const gate = await requireCrmCampaignsAdmin()
  if (!gate.ok) return gate.response!
  try {
    const { id } = await context.params
    const store = getCrmCampaignsStore()
    const existing = await store.getMessage(id)
    if (!existing || existing.status === 'deleted') {
      return NextResponse.json({ error: 'Outreach message not found' }, { status: 404 })
    }

    const body = (await request.json()) as Partial<CrmProspectMessage>
    const editableStatuses: MessageStatus[] = ['draft', 'queued', 'held', 'failed']
    const nextStatus: MessageStatus =
      body.status && editableStatuses.includes(body.status) && existing.status !== 'sent'
        ? body.status
        : existing.status

    const updated: CrmProspectMessage = {
      ...existing,
      status: nextStatus,
      campaignTag: body.campaignTag !== undefined ? body.campaignTag?.trim() || undefined : existing.campaignTag,
      channelId: body.channelId !== undefined ? body.channelId?.trim() || undefined : existing.channelId,
      fromDisplayName: body.fromDisplayName !== undefined ? body.fromDisplayName?.trim() || undefined : existing.fromDisplayName,
      fromEmail: body.fromEmail !== undefined ? body.fromEmail?.trim().toLowerCase() || undefined : existing.fromEmail,
      recipientEmail: body.recipientEmail !== undefined ? body.recipientEmail?.trim().toLowerCase() || undefined : existing.recipientEmail,
      company: body.company !== undefined ? body.company?.trim() || undefined : existing.company,
      subject: body.subject !== undefined ? String(body.subject) : existing.subject,
      body: body.body !== undefined ? String(body.body) : existing.body,
      linklessHtml: body.linklessHtml !== undefined ? Boolean(body.linklessHtml) : existing.linklessHtml,
      targetUrl: body.targetUrl !== undefined ? body.targetUrl?.trim() || undefined : existing.targetUrl,
      notes: body.notes !== undefined ? body.notes?.trim() || undefined : existing.notes,
      updatedBy: gate.adminId,
      updatedAt: new Date().toISOString(),
    }

    await store.saveMessage(updated)
    return NextResponse.json({
      item: updated,
      guardrails: checkLinklessGuardrails({
        recipientEmail: updated.recipientEmail,
        subject: updated.subject,
        body: updated.body,
        linklessHtml: updated.linklessHtml,
      }),
    })
  } catch (err) {
    return crmRouteError(err)
  }
}

export async function DELETE(_request: NextRequest, context: RouteCtx) {
  const gate = await requireCrmCampaignsAdmin()
  if (!gate.ok) return gate.response!
  try {
    const { id } = await context.params
    const store = getCrmCampaignsStore()
    const existing = await store.getMessage(id)
    if (!existing || existing.status === 'deleted') {
      return NextResponse.json({ error: 'Outreach message not found' }, { status: 404 })
    }
    const now = new Date().toISOString()
    await store.saveMessage({
      ...existing,
      status: 'deleted',
      deletedAt: now,
      deletedBy: gate.adminId,
      updatedBy: gate.adminId,
      updatedAt: now,
    })
    return NextResponse.json({ ok: true, id })
  } catch (err) {
    return crmRouteError(err)
  }
}
