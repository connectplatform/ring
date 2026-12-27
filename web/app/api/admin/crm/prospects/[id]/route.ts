import { NextRequest, NextResponse } from 'next/server'
import { crmRouteError, requireCrmCampaignsAdmin } from '@/features/crm-campaigns/lib/admin-route'
import { getCrmCampaignsStore } from '@/features/crm-campaigns/repositories/store'
import { extractHost } from '@/features/crm-campaigns/services/csv-importer'
import type { CrmProspect } from '@/features/crm-campaigns/types'

type RouteCtx = { params: Promise<{ id: string }> }

export async function GET(_request: NextRequest, context: RouteCtx) {
  const gate = await requireCrmCampaignsAdmin()
  if (!gate.ok) return gate.response!
  try {
    const { id } = await context.params
    const store = getCrmCampaignsStore()
    const prospect = await store.getProspect(id)
    if (!prospect || prospect.status === 'deleted') {
      return NextResponse.json({ error: 'Prospect not found' }, { status: 404 })
    }
    const { items: messages } = await store.listMessages({ prospectId: id, limit: 100 })
    return NextResponse.json({ item: prospect, messages })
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
    const existing = await store.getProspect(id)
    if (!existing || existing.status === 'deleted') {
      return NextResponse.json({ error: 'Prospect not found' }, { status: 404 })
    }
    const body = (await request.json()) as Partial<CrmProspect>
    const email = body.email !== undefined ? body.email?.trim().toLowerCase() || undefined : existing.email
    const website = body.website !== undefined ? body.website?.trim() || undefined : existing.website
    const contactFormUrl = body.contactFormUrl !== undefined ? body.contactFormUrl?.trim() || undefined : existing.contactFormUrl
    const domain =
      body.domain !== undefined
        ? body.domain?.trim().toLowerCase() || undefined
        : existing.domain || extractHost(website) || extractHost(contactFormUrl) || extractHost(email)

    const updated: CrmProspect = {
      ...existing,
      kind: body.kind === 'person' || body.kind === 'entity' ? body.kind : existing.kind,
      status: body.status && body.status !== 'deleted' ? body.status : existing.status,
      poolIds: Array.isArray(body.poolIds) ? [...new Set(body.poolIds.map(String).filter(Boolean))] : existing.poolIds,
      stageByPool: body.stageByPool ? { ...existing.stageByPool, ...body.stageByPool } : existing.stageByPool,
      linkedEntityId: body.linkedEntityId !== undefined ? body.linkedEntityId?.trim() || undefined : existing.linkedEntityId,
      parentProspectId: body.parentProspectId !== undefined ? body.parentProspectId?.trim() || undefined : existing.parentProspectId,
      ringUserId: body.ringUserId !== undefined ? body.ringUserId?.trim() || undefined : existing.ringUserId,
      name: body.name !== undefined ? String(body.name).trim() || existing.name : existing.name,
      organization: body.organization !== undefined ? String(body.organization).trim() || existing.organization : existing.organization,
      role: body.role !== undefined ? body.role?.trim() || undefined : existing.role,
      email,
      altEmails: Array.isArray(body.altEmails) ? body.altEmails.map((e) => String(e).trim().toLowerCase()).filter(Boolean) : existing.altEmails,
      domain,
      phone: body.phone !== undefined ? body.phone?.trim() || undefined : existing.phone,
      website,
      contactFormUrl,
      country: body.country !== undefined ? body.country?.trim() || undefined : existing.country,
      focusCategory: body.focusCategory !== undefined ? body.focusCategory?.trim() || undefined : existing.focusCategory,
      language: body.language !== undefined ? body.language?.trim() || undefined : existing.language,
      relationship: body.relationship !== undefined ? body.relationship?.trim() || undefined : existing.relationship,
      ringAngle: body.ringAngle !== undefined ? body.ringAngle?.trim() || undefined : existing.ringAngle,
      suggestedAsk: body.suggestedAsk !== undefined ? body.suggestedAsk?.trim() || undefined : existing.suggestedAsk,
      rank: body.rank !== undefined ? (typeof body.rank === 'number' ? body.rank : undefined) : existing.rank,
      batch: body.batch !== undefined ? body.batch?.trim() || undefined : existing.batch,
      tags: Array.isArray(body.tags) ? body.tags.map(String) : existing.tags,
      notes: body.notes !== undefined ? body.notes?.trim() || undefined : existing.notes,
      unsubscribed: body.unsubscribed !== undefined ? Boolean(body.unsubscribed) : existing.unsubscribed,
      bounced: body.bounced !== undefined ? Boolean(body.bounced) : existing.bounced,
      updatedAt: new Date().toISOString(),
    }
    await store.saveProspect(updated)
    return NextResponse.json({ item: updated })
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
    const existing = await store.getProspect(id)
    if (!existing || existing.status === 'deleted') {
      return NextResponse.json({ error: 'Prospect not found' }, { status: 404 })
    }
    const now = new Date().toISOString()
    await store.saveProspect({
      ...existing,
      status: 'deleted',
      deletedAt: now,
      deletedBy: gate.adminId,
      updatedAt: now,
    })
    return NextResponse.json({ ok: true, id })
  } catch (err) {
    return crmRouteError(err)
  }
}
