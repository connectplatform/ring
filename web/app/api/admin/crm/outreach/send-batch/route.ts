/**
 * Human-triggered ONLY: POST /api/admin/crm/outreach/send-batch
 * Requires platform-admin browser session + { confirmed: true, ids: string[] }.
 * Sends ONLY rows currently in status='queued', transitioning atomically:
 *   queued -> sending -> sent | failed
 * Never callable via MCP or cron.
 */
import { NextRequest, NextResponse } from 'next/server'
import { crmRouteError, requireCrmCampaignsAdmin } from '@/features/crm-campaigns/lib/admin-route'
import { sendQueuedOutreachBatch } from '@/features/crm-campaigns/services/outreach-mailer'

export async function POST(request: NextRequest) {
  const gate = await requireCrmCampaignsAdmin()
  if (!gate.ok) return gate.response!
  try {
    const body = (await request.json()) as {
      confirmed?: boolean
      ids?: unknown
      paceMs?: number
    }
    if (body.confirmed !== true) {
      return NextResponse.json(
        { error: 'Explicit human confirmation (confirmed: true) is required to send outreach emails.' },
        { status: 400 }
      )
    }
    const ids = Array.isArray(body.ids)
      ? body.ids.map((x) => String(x).trim()).filter(Boolean)
      : []
    if (ids.length === 0) {
      return NextResponse.json({ error: 'ids[] must contain at least one queued message id.' }, { status: 400 })
    }
    if (ids.length > 50) {
      return NextResponse.json({ error: 'Batch size capped at 50 messages per confirmation.' }, { status: 400 })
    }

    const paceMs =
      typeof body.paceMs === 'number' && body.paceMs >= 1000 && body.paceMs <= 30000
        ? body.paceMs
        : undefined

    const result = await sendQueuedOutreachBatch({
      ids,
      actorId: gate.adminId,
      paceMs,
    })

    return NextResponse.json(result)
  } catch (err) {
    return crmRouteError(err)
  }
}
