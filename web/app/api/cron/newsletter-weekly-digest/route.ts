import { NextRequest, NextResponse } from 'next/server'
import { connection } from 'next/server'
import { cronAuthorized } from '@/features/newsletter/lib/admin-route'
import { getNewsletterConfig } from '@/features/newsletter/lib/newsletter-runtime-config'
import { runWeeklyDigestBuild } from '@/features/newsletter/services/newsletter-runtime'

/**
 * POST /api/cron/newsletter-weekly-digest (Bearer CRON_SECRET). Clone CronJob: "0 8 * * 1" UTC.
 * Builds the weekly /news digest campaign (idempotent per UTC day). autoSend=true approves it so
 * the dispatcher sends it; otherwise it waits as a draft in /admin/crm/subscriptions.
 * Newsletter or weekly digest off: 204 (clones without migration 061 stay untouched).
 */
export async function POST(request: NextRequest) {
  await connection()
  if (!cronAuthorized(request)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const c = getNewsletterConfig()
  if (!c.enabled || !c.weeklyDigest.enabled) return new NextResponse(null, { status: 204 })
  try {
    const r = await runWeeklyDigestBuild()
    return NextResponse.json({
      success: true,
      status: r.status,
      ...('campaign' in r ? { campaignId: r.campaign.id, campaignStatus: r.campaign.status, articleCount: r.campaign.articleCount } : {}),
    })
  } catch (e) {
    console.error('[cron newsletter-weekly-digest]', e instanceof Error ? e.message : e)
    return NextResponse.json({ success: false, error: e instanceof Error ? e.message : 'failed' }, { status: 500 })
  }
}
