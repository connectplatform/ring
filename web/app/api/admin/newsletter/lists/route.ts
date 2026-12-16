import { NextRequest, NextResponse } from 'next/server'
import { connection } from 'next/server'
import { requireNewsletterAdmin } from '@/features/newsletter/lib/admin-route'
import { getNewsletterStore } from '@/features/newsletter/services/newsletter-store'
import { ensureDefaultLists, upsertList } from '@/features/newsletter/services/list-service'
import { getNewsletterConfig } from '@/features/newsletter/lib/newsletter-runtime-config'
import { isBulkSenderAllowed } from '@/features/newsletter/lib/channel-guard'

export async function GET() {
  await connection()
  const a = await requireNewsletterAdmin()
  if ('response' in a) return a.response
  const store = getNewsletterStore()
  const lists = await ensureDefaultLists(store)
  const subs = await store.querySubscribers({ status: 'active' })
  const counts: Record<string, number> = {}
  for (const s of subs) for (const l of s.listIds ?? []) counts[l] = (counts[l] ?? 0) + 1
  const c = getNewsletterConfig()
  return NextResponse.json({
    lists: lists.map((l) => ({ ...l, activeSubscribers: counts[l.id] ?? 0 })),
    config: {
      senderChannelId: c.senderChannelId,
      excludedChannelIds: c.excludedChannelIds,
      weeklyDigest: c.weeklyDigest,
      telegram: c.telegram,
      throttle: c.throttle,
    },
  })
}

export async function POST(request: NextRequest) {
  await connection()
  const a = await requireNewsletterAdmin()
  if ('response' in a) return a.response
  const body = (await request.json().catch(() => ({}))) as Record<string, unknown>
  const c = getNewsletterConfig()
  const sender = typeof body.senderChannelId === 'string' && body.senderChannelId ? body.senderChannelId : null
  if (sender && !isBulkSenderAllowed(sender, c.excludedChannelIds)) {
    return NextResponse.json({ error: 'Channel ' + sender + ' is excluded from bulk sends' }, { status: 400 })
  }
  try {
    const list = await upsertList(getNewsletterStore(), {
      slug: String(body.slug ?? ''),
      name: String(body.name ?? body.slug ?? ''),
      kind: body.kind === 'monthly' || body.kind === 'weekly_news' ? body.kind : 'custom',
      channels: Array.isArray(body.channels) ? (body.channels as Array<'email' | 'telegram'>) : undefined,
      senderChannelId: sender,
      enabled: body.enabled !== false,
    })
    return NextResponse.json({ list })
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : 'failed' }, { status: 400 })
  }
}
