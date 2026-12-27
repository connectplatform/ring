import { NextRequest, NextResponse } from 'next/server'
import { crmRouteError, requireCrmCampaignsAdmin } from '@/features/crm-campaigns/lib/admin-route'
import {
  importProspectsRows,
  parseCsvText,
  type ImportRowInput,
} from '@/features/crm-campaigns/services/csv-importer'

export async function POST(request: NextRequest) {
  const gate = await requireCrmCampaignsAdmin()
  if (!gate.ok) return gate.response!
  try {
    const sp = request.nextUrl.searchParams
    const dryRunQuery = sp.get('dryRun') === '1' || sp.get('dryRun') === 'true'

    const body = (await request.json()) as {
      poolId?: string
      poolSlug?: string
      campaignTag?: string
      dryRun?: boolean
      csvText?: string
      rows?: ImportRowInput[]
    }

    const dryRun = dryRunQuery || Boolean(body.dryRun)
    const poolId = (body.poolId || body.poolSlug || 'cpool_imported').trim()
    const rows: ImportRowInput[] = Array.isArray(body.rows)
      ? body.rows
      : typeof body.csvText === 'string' && body.csvText.trim()
        ? parseCsvText(body.csvText)
        : []

    if (rows.length === 0) {
      return NextResponse.json({ error: 'Provide non-empty csvText or rows[]' }, { status: 400 })
    }

    const report = await importProspectsRows({
      rows,
      poolId,
      poolSlug: body.poolSlug || poolId,
      campaignTag: body.campaignTag,
      ownerUserId: gate.userId,
      actorId: gate.adminId,
      dryRun,
    })

    return NextResponse.json({ report })
  } catch (err) {
    return crmRouteError(err)
  }
}
