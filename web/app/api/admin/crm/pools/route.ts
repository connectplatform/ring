import crypto from 'crypto'
import { NextRequest, NextResponse } from 'next/server'
import { crmRouteError, requireCrmCampaignsAdmin } from '@/features/crm-campaigns/lib/admin-route'
import { getCrmCampaignsStore } from '@/features/crm-campaigns/repositories/store'
import { DEFAULT_POOL_STAGES, type CrmProspectPool, type PoolStatus } from '@/features/crm-campaigns/types'

export async function GET(request: NextRequest) {
  const gate = await requireCrmCampaignsAdmin()
  if (!gate.ok) return gate.response!
  try {
    const sp = request.nextUrl.searchParams
    const status = (sp.get('status') as PoolStatus | 'all' | null) || undefined
    const campaignTag = sp.get('campaignTag') || undefined
    const items = await getCrmCampaignsStore().listPools({ status, campaignTag })
    return NextResponse.json({ items, total: items.length })
  } catch (err) {
    return crmRouteError(err)
  }
}

export async function POST(request: NextRequest) {
  const gate = await requireCrmCampaignsAdmin()
  if (!gate.ok) return gate.response!
  try {
    const body = (await request.json()) as Partial<CrmProspectPool>
    const name = String(body.name || '').trim()
    if (!name) {
      return NextResponse.json({ error: 'Pool name is required' }, { status: 400 })
    }
    const slug = (body.slug || name)
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9-]+/g, '-')
      .replace(/^-|-$/g, '')
    if (!slug) {
      return NextResponse.json({ error: 'Valid slug is required' }, { status: 400 })
    }

    const store = getCrmCampaignsStore()
    const existing = await store.getPoolBySlug(slug)
    if (existing) {
      return NextResponse.json({ error: `Pool with slug "${slug}" already exists` }, { status: 409 })
    }

    const now = new Date().toISOString()
    const pool: CrmProspectPool = {
      id: `cpool_${crypto.randomUUID().replace(/-/g, '').slice(0, 14)}`,
      slug,
      name,
      description: body.description?.trim() || undefined,
      campaignTag: (body.campaignTag || slug).trim(),
      status: body.status === 'archived' ? 'archived' : 'active',
      ownerUserId: gate.userId,
      defaultChannelId: body.defaultChannelId?.trim() || undefined,
      stages:
        Array.isArray(body.stages) && body.stages.length > 0
          ? body.stages.map((s) => String(s).trim()).filter(Boolean)
          : [...DEFAULT_POOL_STAGES],
      startDate: body.startDate || undefined,
      targetEndDate: body.targetEndDate || undefined,
      tags: Array.isArray(body.tags) ? body.tags.map(String) : [],
      metadata: body.metadata && typeof body.metadata === 'object' ? body.metadata : undefined,
      createdAt: now,
      updatedAt: now,
    }
    await store.savePool(pool)
    return NextResponse.json({ item: pool }, { status: 201 })
  } catch (err) {
    return crmRouteError(err)
  }
}
