import { NextRequest, NextResponse } from 'next/server'
import { connection } from 'next/server'
import { getNewsletterConfig } from '@/features/newsletter/lib/newsletter-runtime-config'
import { getNewsletterCopy } from '@/features/newsletter/lib/newsletter-copy'
import { escapeHtml } from '@/features/newsletter/lib/email-utils'
import { verifyNewsletterToken } from '@/features/newsletter/lib/newsletter-token'
import { newsletterContext } from '@/features/newsletter/services/newsletter-runtime'
import { unsubscribeByToken } from '@/features/newsletter/services/subscriber-service'

function page(title: string, inner: string, status = 200): NextResponse {
  const html =
    '<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex">' +
    '<title>' + escapeHtml(title) + '</title></head><body style="font-family:Arial,Helvetica,sans-serif;max-width:480px;margin:64px auto;padding:0 16px;color:#111">' +
    inner + '</body></html>'
  return new NextResponse(html, { status, headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' } })
}

/** GET: confirmation page only (link scanners and prefetchers never unsubscribe anyone). */
export async function GET(request: NextRequest) {
  await connection()
  if (!getNewsletterConfig().enabled) return NextResponse.json({ error: 'Not found' }, { status: 404 })
  const url = new URL(request.url)
  const token = url.searchParams.get('t') || ''
  const copy = getNewsletterCopy(url.searchParams.get('l'))
  const { secret } = newsletterContext()
  if (!verifyNewsletterToken(token, secret, 'unsubscribe')) {
    return page(copy.unsubscribe.pageTitle, '<p>' + escapeHtml(copy.unsubscribe.invalid) + '</p>', 400)
  }
  return page(
    copy.unsubscribe.pageTitle,
    '<h1 style="font-size:20px">' + escapeHtml(copy.unsubscribe.pageTitle) + '</h1><p>' + escapeHtml(copy.unsubscribe.confirmPrompt) + '</p>' +
      '<form method="post" action="/api/newsletter/unsubscribe?' + escapeHtml(url.searchParams.toString()) + '">' +
      '<input type="hidden" name="t" value="' + escapeHtml(token) + '">' +
      '<button type="submit" style="padding:10px 18px;font-size:15px">' + escapeHtml(copy.unsubscribe.confirmButton) + '</button></form>',
  )
}

/**
 * POST: RFC 8058 one-click (body List-Unsubscribe=One-Click, token in the URL) or the browser
 * confirm form above. Idempotent.
 */
export async function POST(request: NextRequest) {
  await connection()
  if (!getNewsletterConfig().enabled) return NextResponse.json({ error: 'Not found' }, { status: 404 })
  const url = new URL(request.url)
  let form: Record<string, string> = {}
  try {
    const fd = await request.formData()
    form = Object.fromEntries([...fd.entries()].map(([k, v]) => [k, String(v)]))
  } catch {
    form = {}
  }
  const token = form.t || url.searchParams.get('t') || ''
  const oneClick = form['List-Unsubscribe'] === 'One-Click'
  const copy = getNewsletterCopy(url.searchParams.get('l'))
  const { store, secret } = newsletterContext()
  const r = await unsubscribeByToken(store, token, secret).catch((e) => {
    console.error('[newsletter] unsubscribe failed', e instanceof Error ? e.message : e)
    return { ok: false }
  })
  if (oneClick) return new NextResponse(r.ok ? 'ok' : 'invalid', { status: r.ok ? 200 : 400 })
  return r.ok
    ? page(copy.unsubscribe.pageTitle, '<p>' + escapeHtml(copy.unsubscribe.done) + '</p>')
    : page(copy.unsubscribe.pageTitle, '<p>' + escapeHtml(copy.unsubscribe.invalid) + '</p>', 400)
}
