/**
 * Shared-secret webhook for poller.py or external IMAP bridge:
 * POST /api/admin/crm/outreach/events
 * Authenticated via CRM_OUTREACH_WEBHOOK_SECRET (Authorization: Bearer <secret> or X-CRM-Webhook-Secret).
 * Records inbound 'reply' or 'bounce' events against crm_prospect_messages + crm_prospects.
 */
import crypto from 'crypto'
import { NextRequest, NextResponse } from 'next/server'
import { isCrmCampaignsEnabled } from '@/lib/ring-config-core'
import { crmRouteError } from '@/features/crm-campaigns/lib/admin-route'
import {
  attributeInboundEmail,
  type InboundEmailEventInput,
} from '@/features/crm-campaigns/services/reply-attribution'

function verifyWebhookSecret(request: NextRequest): boolean {
  const expected = (process.env.CRM_OUTREACH_WEBHOOK_SECRET || '').trim()
  if (!expected) return false
  const auth = request.headers.get('authorization') || ''
  const bearer = auth.startsWith('Bearer ') ? auth.slice(7).trim() : ''
  const headerSecret = (request.headers.get('x-crm-webhook-secret') || '').trim()
  const provided = bearer || headerSecret
  if (!provided) return false
  const a = crypto.createHash('sha256').update(provided, 'utf8').digest()
  const b = crypto.createHash('sha256').update(expected, 'utf8').digest()
  return crypto.timingSafeEqual(a, b)
}

export async function POST(request: NextRequest) {
  if (!isCrmCampaignsEnabled()) {
    return NextResponse.json(
      { error: 'CRM Campaign Tracker is not enabled on this platform' },
      { status: 404 }
    )
  }
  if (!verifyWebhookSecret(request)) {
    return NextResponse.json({ error: 'Unauthorized webhook request' }, { status: 401 })
  }

  try {
    const body = (await request.json()) as Partial<InboundEmailEventInput> & {
      events?: InboundEmailEventInput[]
    }

    if (Array.isArray(body.events)) {
      const results = []
      for (const ev of body.events) {
        results.push(await attributeInboundEmail(ev))
      }
      return NextResponse.json({ ok: true, results })
    }

    if (!body.fromEmail && !body.inReplyTo && !body.bouncedRecipient) {
      return NextResponse.json(
        { error: 'Provide fromEmail, inReplyTo, or bouncedRecipient' },
        { status: 400 }
      )
    }

    const result = await attributeInboundEmail({
      fromEmail: body.fromEmail || '',
      fromName: body.fromName,
      subject: body.subject || '',
      bodyText: body.bodyText,
      messageId: body.messageId,
      inReplyTo: body.inReplyTo,
      references: Array.isArray(body.references) ? body.references : undefined,
      threadId: body.threadId,
      receivedAt: body.receivedAt,
      eventKind: body.eventKind === 'bounce' || body.eventKind === 'reply' ? body.eventKind : undefined,
      bouncedRecipient: body.bouncedRecipient,
    })

    return NextResponse.json({ ok: true, result })
  } catch (err) {
    return crmRouteError(err)
  }
}
