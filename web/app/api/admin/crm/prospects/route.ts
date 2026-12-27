import crypto from 'crypto'
import { NextRequest, NextResponse } from 'next/server'
import { crmRouteError, requireCrmCampaignsAdmin } from '@/features/crm-campaigns/lib/admin-route'
import { getCrmCampaignsStore } from '@/features/crm-campaigns/repositories/store'
import { extractHost } from '@/features/crm-campaigns/services/csv-importer'
import type { CrmProspect, ProspectKind, ProspectStatus } from '@/features/crm-campaigns/types'

export async function GET(request: NextRequest) {
  const gate = await requireCrmCampaignsAdmin()
  if (!gate.ok) return gate.response!
  try {
    const sp = request.nextUrl.searchParams
    const hasEmailParam = sp.get('hasEmail')
    const hasEmail =
      hasEmailParam === 'true' ? true : hasEmailParam === 'false' ? false : undefined
    const limit = Math.min(500, Math.max(1, Number(sp.get('limit') || '100') || 100))
    const offset = Math.max(0, Number(sp.get('offset') || '0') || 0)

    const { items, total } = await getCrmCampaignsStore().listProspects({
      poolId: sp.get('poolId') || undefined,
      kind: (sp.get('kind') as ProspectKind | null) || undefined,
      status: (sp.get('status') as ProspectStatus | null) || undefined,
      batch: sp.get('batch') || undefined,
      linkedEntityId: sp.get('linkedEntityId') || undefined,
      hasEmail,
      q: sp.get('q') || undefined,
      limit,
      offset,
    })
    return NextResponse.json({ items, total, limit, offset })
  } catch (err) {
    return crmRouteError(err)
  }
}

export async function POST(request: NextRequest) {
  const gate = await requireCrmCampaignsAdmin()
  if (!gate.ok) return gate.response!
  try {
    const body = (await request.json()) as Partial<CrmProspect>
    const organization = String(body.organization || body.name || '').trim()
    const name = String(body.name || organization).trim()
    if (!organization && !body.email) {
      return NextResponse.json({ error: 'organization, name, or email is required' }, { status: 400 })
    }
    const email = body.email?.trim().toLowerCase() || undefined
    const website = body.website?.trim() || undefined
    const contactFormUrl = body.contactFormUrl?.trim() || undefined
    const domain =
      body.domain?.trim().toLowerCase() ||
      extractHost(website) ||
      extractHost(contactFormUrl) ||
      extractHost(email)
    const poolIds = Array.isArray(body.poolIds) ? [...new Set(body.poolIds.map(String).filter(Boolean))] : []
    const status: ProspectStatus = body.status && body.status !== 'deleted' ? body.status : 'new'
    const stageByPool: Record<string, string> = { ...(body.stageByPool || {}) }
    for (const pid of poolIds) {
      if (!stageByPool[pid]) stageByPool[pid] = status
    }

    const now = new Date().toISOString()
    const prospect: CrmProspect = {
      id: `cpro_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`,
      kind: body.kind === 'person' ? 'person' : 'entity',
      status,
      poolIds,
      stageByPool,
      linkedEntityId: body.linkedEntityId?.trim() || undefined,
      parentProspectId: body.parentProspectId?.trim() || undefined,
      ringUserId: body.ringUserId?.trim() || undefined,
      contactId: body.contactId?.trim() || undefined,
      ownerUserId: gate.userId,
      name: name || email || 'Unnamed',
      organization: organization || name || email || 'Unnamed',
      role: body.role?.trim() || undefined,
      email,
      altEmails: Array.isArray(body.altEmails) ? body.altEmails.map((e) => String(e).trim().toLowerCase()).filter(Boolean) : [],
      domain,
      phone: body.phone?.trim() || undefined,
      website,
      contactFormUrl,
      socialLinks: body.socialLinks && typeof body.socialLinks === 'object' ? body.socialLinks : undefined,
      country: body.country?.trim() || undefined,
      focusCategory: body.focusCategory?.trim() || undefined,
      language: body.language?.trim() || undefined,
      relationship: body.relationship?.trim() || undefined,
      ringAngle: body.ringAngle?.trim() || undefined,
      suggestedAsk: body.suggestedAsk?.trim() || undefined,
      rank: typeof body.rank === 'number' ? body.rank : undefined,
      batch: body.batch?.trim() || undefined,
      source: body.source?.trim() || 'manual',
      tags: Array.isArray(body.tags) ? body.tags.map(String) : [],
      notes: body.notes?.trim() || undefined,
      totalMessages: 0,
      createdAt: now,
      updatedAt: now,
    }
    await getCrmCampaignsStore().saveProspect(prospect)
    return NextResponse.json({ item: prospect }, { status: 201 })
  } catch (err) {
    return crmRouteError(err)
  }
}
