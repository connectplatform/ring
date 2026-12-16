import { NextRequest, NextResponse } from 'next/server'
import { connection } from 'next/server'
import { requireNewsletterAdmin } from '@/features/newsletter/lib/admin-route'
import { newsletterContext, runNewsletterDispatch } from '@/features/newsletter/services/newsletter-runtime'
import { setCampaignStatus } from '@/features/newsletter/services/campaign-service'

/** Preview: full rendered snapshot per locale. */
export async function GET(_request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  await connection()
  const a = await requireNewsletterAdmin()
  if ('response' in a) return a.response
  const { id } = await params
  const c = await newsletterContext().store.getCampaign(id)
  if (!c) return NextResponse.json({ error: 'not found' }, { status: 404 })
  return NextResponse.json({ campaign: c })
}

/**
 * POST { action: 'approve' | 'cancel' | 'send' }.
 * 'send' approves a draft (if needed) and runs one dispatcher batch for this campaign now;
 * the 5-minute dispatcher CronJob finishes the rest.
 */
export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  await connection()
  const a = await requireNewsletterAdmin()
  if ('response' in a) return a.response
  const { id } = await params
  const body = (await request.json().catch(() => ({}))) as { action?: string }
  const { store, config } = newsletterContext()
  const guard = { excludedChannelIds: config.excludedChannelIds }
  try {
    if (body.action === 'approve' || body.action === 'cancel') {
      return NextResponse.json({ campaign: await setCampaignStatus(store, id, body.action, a.adminId, new Date(), guard) })
    }
    if (body.action === 'send') {
      const c = await store.getCampaign(id)
      if (!c) return NextResponse.json({ error: 'not found' }, { status: 404 })
      if (c.status === 'draft') await setCampaignStatus(store, id, 'approve', a.adminId, new Date(), guard)
      const result = await runNewsletterDispatch({ campaignId: id })
      return NextResponse.json({ result, campaign: await store.getCampaign(id) })
    }
    return NextResponse.json({ error: 'unknown action' }, { status: 400 })
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : 'failed' }, { status: 400 })
  }
}
