import { NextRequest, NextResponse } from 'next/server'
import { connection } from 'next/server'
import { requireNewsletterAdmin } from '@/features/newsletter/lib/admin-route'
import { newsletterContext } from '@/features/newsletter/services/newsletter-runtime'
import { createCampaign } from '@/features/newsletter/services/campaign-service'
import type { CampaignChannel } from '@/features/newsletter/types'

export async function GET() {
  await connection()
  const a = await requireNewsletterAdmin()
  if ('response' in a) return a.response
  const { store } = newsletterContext()
  const campaigns = await store.listCampaigns({ limit: 50 })
  // List view: drop rendered html to keep the payload small.
  return NextResponse.json({
    campaigns: campaigns.map((c) => ({
      ...c,
      content: Object.fromEntries(Object.entries(c.content ?? {}).map(([l, v]) => [l, { subject: v.subject }])),
    })),
  })
}

/** POST { type: 'monthly'|'custom', list, channel, bodies: { en: { subject, body }, uk: {...} }, scheduledAt? } */
export async function POST(request: NextRequest) {
  await connection()
  const a = await requireNewsletterAdmin()
  if ('response' in a) return a.response
  const body = (await request.json().catch(() => ({}))) as Record<string, unknown>
  const ctx = newsletterContext()
  const channel: CampaignChannel = body.channel === 'telegram' || body.channel === 'both' ? body.channel : 'email'
  try {
    const campaign = await createCampaign(
      ctx.store,
      ctx.config,
      {
        type: body.type === 'custom' ? 'custom' : 'monthly',
        listSlug: String(body.list || 'monthly'),
        channel,
        bodies: (body.bodies ?? {}) as Record<string, { subject: string; body: string }>,
        createdBy: a.adminId,
        scheduledAt: typeof body.scheduledAt === 'string' && body.scheduledAt ? new Date(body.scheduledAt).toISOString() : null,
      },
      { siteName: ctx.siteName },
    )
    return NextResponse.json({ campaign })
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : 'failed' }, { status: 400 })
  }
}
