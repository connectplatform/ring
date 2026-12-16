import { NextRequest, NextResponse } from 'next/server'
import { connection } from 'next/server'
import { cronAuthorized } from '@/features/newsletter/lib/admin-route'
import { getNewsletterConfig } from '@/features/newsletter/lib/newsletter-runtime-config'
import { runNewsletterDispatch } from '@/features/newsletter/services/newsletter-runtime'

/**
 * POST /api/cron/newsletter-dispatch (Bearer CRON_SECRET). Clone CronJob: every 5 minutes,
 * concurrencyPolicy Forbid. Sends approved campaigns in batches (newsletter.throttle.batchSize).
 * Newsletter off: 204.
 */
export async function POST(request: NextRequest) {
  await connection()
  if (!cronAuthorized(request)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  if (!getNewsletterConfig().enabled) return new NextResponse(null, { status: 204 })
  try {
    const result = await runNewsletterDispatch()
    return NextResponse.json({ success: true, ...result })
  } catch (e) {
    console.error('[cron newsletter-dispatch]', e instanceof Error ? e.message : e)
    return NextResponse.json({ success: false, error: e instanceof Error ? e.message : 'failed' }, { status: 500 })
  }
}
