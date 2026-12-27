/**
 * Same-clone Entity linker auto-suggest: searches entities.id in this clone's DB
 * by name or website host. Never references cross-clone entities.
 */
import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/database'
import { crmRouteError, requireCrmCampaignsAdmin } from '@/features/crm-campaigns/lib/admin-route'
import { extractHost } from '@/features/crm-campaigns/services/csv-importer'

interface EntityDoc extends Record<string, unknown> {
  id: string
  name?: string
  website?: string
  type?: string
  status?: string
}

export async function GET(request: NextRequest) {
  const gate = await requireCrmCampaignsAdmin()
  if (!gate.ok) return gate.response!
  try {
    const sp = request.nextUrl.searchParams
    const q = (sp.get('q') || '').trim().toLowerCase()
    const websiteHost = extractHost(sp.get('website') || undefined)

    const res = await db().queryDocs<EntityDoc>({
      collection: 'entities',
      filters: [],
      pagination: { limit: 500 },
    })
    const all = res.success && res.data ? res.data : []

    const scored = all
      .filter((e) => e.status !== 'deleted')
      .map((e) => {
        let score = 0
        const eHost = extractHost(typeof e.website === 'string' ? e.website : undefined)
        const eName = String(e.name || '').toLowerCase()
        if (websiteHost && eHost && eHost === websiteHost) score += 100
        if (q && eName === q) score += 80
        else if (q && eName.includes(q)) score += 40
        else if (q && eHost && eHost.includes(q)) score += 30
        return { entity: e, score }
      })
      .filter((x) => (q || websiteHost ? x.score > 0 : true))
      .sort((a, b) => b.score - a.score)
      .slice(0, 15)
      .map((x) => ({
        id: x.entity.id,
        name: String(x.entity.name || x.entity.id),
        website: typeof x.entity.website === 'string' ? x.entity.website : undefined,
        type: typeof x.entity.type === 'string' ? x.entity.type : undefined,
        score: x.score,
      }))

    return NextResponse.json({ items: scored })
  } catch (err) {
    return crmRouteError(err)
  }
}
