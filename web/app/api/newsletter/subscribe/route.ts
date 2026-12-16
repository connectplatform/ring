import { NextRequest, NextResponse } from 'next/server'
import { connection } from 'next/server'
import { createHash } from 'crypto'
import { rateLimit, keyFromRequest } from '@/lib/rate-limit'
import { getNewsletterConfig } from '@/features/newsletter/lib/newsletter-runtime-config'
import { newsletterContext } from '@/features/newsletter/services/newsletter-runtime'
import { ensureDefaultLists } from '@/features/newsletter/services/list-service'
import { NewsletterError, subscribeEmail } from '@/features/newsletter/services/subscriber-service'
import { isValidLocale } from '@/lib/locale-config'

function safeReturnTo(v: unknown): string | null {
  const s = typeof v === 'string' ? v : ''
  return s.startsWith('/') && !s.startsWith('//') && !s.includes('\\') ? s.slice(0, 300) : null
}

function withStatus(path: string, status: string): string {
  const [p, hash] = path.split('#')
  return p + (p.includes('?') ? '&' : '?') + 'newsletter=' + status + (hash ? '#' + hash : '')
}

/**
 * POST /api/newsletter/subscribe. JSON or plain HTML form (no JS needed: 303 back to returnTo).
 * Always answers the same way for valid input (no account enumeration).
 */
export async function POST(request: NextRequest) {
  await connection()
  if (!getNewsletterConfig().enabled) return NextResponse.json({ error: 'Not found' }, { status: 404 })

  const ct = request.headers.get('content-type') || ''
  const isForm = ct.includes('application/x-www-form-urlencoded') || ct.includes('multipart/form-data')
  let body: Record<string, unknown> = {}
  try {
    body = isForm ? Object.fromEntries((await request.formData()).entries()) : await request.json()
  } catch {
    body = {}
  }
  const returnTo = isForm ? safeReturnTo(body.returnTo) : null
  const reply = (status: 'subscribed' | 'invalid' | 'error' | 'limited', code: number) =>
    returnTo
      ? NextResponse.redirect(new URL(withStatus(returnTo, status), request.url), 303)
      : NextResponse.json({ ok: status === 'subscribed', status }, { status: code })

  if (!rateLimit('newsletter:' + keyFromRequest(request), 5, 60_000).ok) return reply('limited', 429)
  // Honeypot: bots fill hidden fields; pretend success.
  if (typeof body.website === 'string' && body.website.trim()) return reply('subscribed', 200)

  const ctx = newsletterContext()
  const locale = typeof body.locale === 'string' && isValidLocale(body.locale) ? body.locale : 'en'
  const ip = (request.headers.get('x-forwarded-for') || '').split(',')[0].trim()
  try {
    await ensureDefaultLists(ctx.store)
    // TODO(subscriptions): implement double opt-in email confirmation flow (TBD). Today the public
    // form subscribes as 'active' immediately (Ray, Dec 2026); the confirm mail plugs in here.
    await subscribeEmail(
      ctx.store,
      {
        email: String(body.email ?? ''),
        listSlug: typeof body.list === 'string' && body.list ? body.list : ctx.config.defaultListSlug,
        locale,
        source: 'public_form',
        consent: {
          method: 'public_form',
          at: new Date().toISOString(),
          ipHash: ip ? createHash('sha256').update(ip + ':' + ctx.secret).digest('hex').slice(0, 32) : null,
        },
      },
      { secret: ctx.secret, baseUrl: ctx.baseUrl },
    )
    return reply('subscribed', 200)
  } catch (e) {
    if (e instanceof NewsletterError && (e.code === 'invalid_email' || e.code === 'unknown_list' || e.code === 'list_disabled')) {
      return reply('invalid', 400)
    }
    console.error('[newsletter] subscribe failed', e instanceof Error ? e.message : e)
    return reply('error', 500)
  }
}
