import { NextRequest, NextResponse } from 'next/server'
import { crmRouteError, requireCrmCampaignsAdmin } from '@/features/crm-campaigns/lib/admin-route'
import { getCrmCampaignsStore } from '@/features/crm-campaigns/repositories/store'
import type { CrmProspectPool } from '@/features/crm-campaigns/types'

type RouteCtx = { params: Promise<{ id: string }> }

export async function GET(_request: NextRequest, context: RouteCtx) {
  const gate = await requireCrmCampaignsAdmin()
  if (!gate.ok) return gate.response!
  try {
    const { id } = await context.params
    const pool = await getCrmCampaignsStore().getPool(id)
    if (!pool || pool.status === 'deleted') {
      return NextResponse.json({ error: 'Pool not found' }, { status: 404 })
    }
    return NextResponse.json({ item: pool })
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
    const existing = await store.getPool(id)
    if (!existing || existing.status === 'deleted') {
      return NextResponse.json({ error: 'Pool not found' }, { status: 404 })
    }
    const body = (await request.json()) as Partial<CrmProspectPool>
    const updated: CrmProspectPool = {
      ...existing,
      name: body.name !== undefined ? String(body.name).trim() || existing.name : existing.name,
      description: body.description !== undefined ? body.description?.trim() || undefined : existing.description,
      campaignTag: body.campaignTag !== undefined ? String(body.campaignTag).trim() || existing.campaignTag : existing.campaignTag,
      status: body.status === 'active' || body.status === 'archived' ? body.status : existing.status,
      defaultChannelId: body.defaultChannelId !== undefined ? body.defaultChannelId?.trim() || undefined : existing.defaultChannelId,
      stages: Array.isArray(body.stages) && body.stages.length > 0 ? body.stages.map(String) : existing.stages,
      startDate: body.startDate !== undefined ? body.startDate || undefined : existing.startDate,
      targetEndDate: body.targetEndDate !== undefined ? body.targetEndDate || undefined : existing.targetEndDate,
      tags: Array.isArray(body.tags) ? body.tags.map(String) : existing.tags,
      metadata: body.metadata !== undefined ? body.metadata : existing.metadata,
      updatedAt: new Date().toISOString(),
    }
    await store.savePool(updated)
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
    const existing = await store.getPool(id)
    if (!existing || existing.status === 'deleted') {
      return NextResponse.json({ error: 'Pool not found' }, { status: 404 })
    }
    const now = new Date().toISOString()
    await store.savePool({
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
