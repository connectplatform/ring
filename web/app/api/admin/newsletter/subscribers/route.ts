import { NextRequest, NextResponse } from 'next/server'
import { connection } from 'next/server'
import { requireNewsletterAdmin } from '@/features/newsletter/lib/admin-route'
import { newsletterContext } from '@/features/newsletter/services/newsletter-runtime'
import { ensureDefaultLists } from '@/features/newsletter/services/list-service'
import { NewsletterError, subscribeEmail } from '@/features/newsletter/services/subscriber-service'
import type { SubscriberStatus } from '@/features/newsletter/types'

const STATUSES: SubscriberStatus[] = ['pending', 'active', 'unsubscribed', 'bounced']

export async function GET(request: NextRequest) {
  await connection()
  const a = await requireNewsletterAdmin()
  if ('response' in a) return a.response
  const url = new URL(request.url)
  const status = url.searchParams.get('status') as SubscriberStatus | null
  const { store } = newsletterContext()
  const rows = await store.querySubscribers({
    status: status && STATUSES.includes(status) ? status : undefined,
    listId: url.searchParams.get('list') || undefined,
    search: url.searchParams.get('q') || undefined,
    limit: Math.min(Number(url.searchParams.get('limit')) || 100, 500),
    offset: Number(url.searchParams.get('offset')) || 0,
  })
  return NextResponse.json({ subscribers: rows })
}

/** Manual add. Admin consent attestation required for 'active'; without it the row is 'pending'. */
export async function POST(request: NextRequest) {
  await connection()
  const a = await requireNewsletterAdmin()
  if ('response' in a) return a.response
  const body = (await request.json().catch(() => ({}))) as Record<string, unknown>
  const ctx = newsletterContext()
  const attested = body.consentAttested === true
  try {
    await ensureDefaultLists(ctx.store)
    // TODO(subscriptions): implement double opt-in email confirmation flow (TBD) for non-attested adds.
    const r = await subscribeEmail(
      ctx.store,
      {
        email: String(body.email ?? ''),
        listSlug: String(body.list || ctx.config.defaultListSlug),
        locale: String(body.locale || 'en'),
        name: typeof body.name === 'string' ? body.name : null,
        source: 'admin_manual',
        consent: attested
          ? { method: 'admin_attestation', at: new Date().toISOString(), attestedBy: a.adminId, note: String(body.consentNote || 'manual add') }
          : { method: 'none', at: new Date().toISOString(), attestedBy: a.adminId, note: 'manual add without attestation' },
        allowReactivate: attested && body.reactivate === true,
      },
      { secret: ctx.secret, baseUrl: ctx.baseUrl },
    )
    return NextResponse.json({ subscriber: r.subscriber, created: r.created })
  } catch (e) {
    const code = e instanceof NewsletterError ? 400 : 500
    return NextResponse.json({ error: e instanceof Error ? e.message : 'failed' }, { status: code })
  }
}

/** PATCH { id, status: 'unsubscribed' | 'active' } (admin override, e.g. a mailed opt-out request). */
export async function PATCH(request: NextRequest) {
  await connection()
  const a = await requireNewsletterAdmin()
  if ('response' in a) return a.response
  const body = (await request.json().catch(() => ({}))) as { id?: string; status?: SubscriberStatus }
  const { store } = newsletterContext()
  const sub = body.id ? await store.getSubscriber(body.id) : null
  if (!sub || !body.status || !STATUSES.includes(body.status)) return NextResponse.json({ error: 'invalid' }, { status: 400 })
  const now = new Date().toISOString()
  const saved = await store.saveSubscriber({
    ...sub,
    status: body.status,
    unsubscribedAt: body.status === 'unsubscribed' ? now : sub.unsubscribedAt ?? null,
    updatedAt: now,
  })
  return NextResponse.json({ subscriber: saved })
}
