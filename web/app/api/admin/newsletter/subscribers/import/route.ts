import { NextRequest, NextResponse } from 'next/server'
import { connection } from 'next/server'
import { requireNewsletterAdmin } from '@/features/newsletter/lib/admin-route'
import { newsletterContext } from '@/features/newsletter/services/newsletter-runtime'
import { ensureDefaultLists } from '@/features/newsletter/services/list-service'
import { importSubscribersCsv } from '@/features/newsletter/services/subscriber-service'

const MAX_CSV_BYTES = 2_000_000

/**
 * POST { csv, list, defaultLocale, consentAttested, consentNote }.
 * consentAttested=true: the admin attests consent; rows become 'active' (opt-outs stay unsubscribed).
 * consentAttested=false: rows are 'pending' and never mailed.
 * TODO(subscriptions): implement double opt-in email confirmation flow (TBD) to activate pending rows.
 */
export async function POST(request: NextRequest) {
  await connection()
  const a = await requireNewsletterAdmin()
  if ('response' in a) return a.response
  const body = (await request.json().catch(() => ({}))) as Record<string, unknown>
  const csv = typeof body.csv === 'string' ? body.csv : ''
  if (!csv.trim() || csv.length > MAX_CSV_BYTES) return NextResponse.json({ error: 'csv missing or too large' }, { status: 400 })
  const ctx = newsletterContext()
  try {
    await ensureDefaultLists(ctx.store)
    const result = await importSubscribersCsv(
      ctx.store,
      {
        csv,
        listSlug: String(body.list || ctx.config.defaultListSlug),
        defaultLocale: String(body.defaultLocale || 'en'),
        consentAttested: body.consentAttested === true,
        attestedBy: a.adminId,
        note: typeof body.consentNote === 'string' ? body.consentNote.slice(0, 500) : undefined,
      },
      { secret: ctx.secret, baseUrl: ctx.baseUrl },
    )
    return NextResponse.json({ result })
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : 'import failed' }, { status: 400 })
  }
}
