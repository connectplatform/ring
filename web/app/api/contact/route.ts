import { NextResponse, connection } from 'next/server'
import { rateLimit } from '@/lib/rate-limit'
import { submitPlatformContactInquiry } from '@/features/forms/services/platform-contact-submit'
import { DEFAULT_LOCALE, isValidLocale, type Locale } from '@/lib/locale-config'
import { withLocalePath } from '@/lib/hreflang'
import { getCorsAllowedOrigins, getPlatformIdentity, getSiteBaseUrl } from '@/lib/ring-config-core'

function trustedRequestHosts(): Set<string> {
  const hosts = new Set<string>(['localhost', '127.0.0.1'])
  try {
    const site = new URL(getSiteBaseUrl())
    hosts.add(site.host)
    hosts.add(site.hostname)
  } catch {
    /* ignore malformed site base */
  }
  return hosts
}

function isTrustedRequestHost(host: string): boolean {
  const trusted = trustedRequestHosts()
  if (trusted.has(host)) return true
  const hostname = host.replace(/:\d+$/, '')
  return trusted.has(hostname) || hostname === 'localhost' || hostname === '127.0.0.1'
}

function allowedOrigins(request: Request): Set<string> {
  const origins = new Set(getCorsAllowedOrigins())
  try {
    origins.add(new URL(getSiteBaseUrl()).origin)
  } catch {
    /* ignore malformed site base */
  }
  const host = request.headers.get('host')
  // Only trust Host when it matches the clone site or local loopback.
  // A spoofed Host must never become a CORS allowlist entry.
  if (host && isTrustedRequestHost(host)) {
    const proto = request.headers.get('x-forwarded-proto')?.split(',')[0]?.trim()
    if (proto) origins.add(`${proto}://${host}`)
    else {
      origins.add(`http://${host}`)
      origins.add(`https://${host}`)
    }
  }
  return origins
}

function corsHeaders(request: Request, origin: string | null): HeadersInit {
  const allow = origin && allowedOrigins(request).has(origin) ? origin : ''
  return {
    ...(allow ? { 'Access-Control-Allow-Origin': allow } : {}),
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
    Vary: 'Origin',
  }
}

function json(request: Request, body: unknown, status: number, origin: string | null) {
  return NextResponse.json(body, { status, headers: corsHeaders(request, origin) })
}

export function OPTIONS(request: Request) {
  const origin = request.headers.get('origin')
  if (origin && !allowedOrigins(request).has(origin)) {
    return new NextResponse(null, { status: 403, headers: corsHeaders(request, origin) })
  }
  return new NextResponse(null, { status: 204, headers: corsHeaders(request, origin) })
}

function nameFromEmail(email: string): string {
  const local = email.split('@')[0] || 'Visitor'
  const cleaned = local.replace(/[._+-]+/g, ' ').replace(/\s+/g, ' ').trim()
  return cleaned || 'Visitor'
}

function clientIp(request: Request): string {
  return (
    request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ||
    request.headers.get('x-real-ip') ||
    'unknown'
  )
}

function hostFromUrl(value: string | null): string | null {
  if (!value) return null
  try {
    return new URL(value).host
  } catch {
    return null
  }
}

function allowedFormHosts(request: Request): Set<string> {
  const hosts = new Set<string>()
  const requestHost = request.headers.get('host')
  if (requestHost && isTrustedRequestHost(requestHost)) hosts.add(requestHost)
  try {
    hosts.add(new URL(getSiteBaseUrl()).host)
  } catch {
    /* ignore malformed site base */
  }
  hosts.add('localhost:3000')
  hosts.add('127.0.0.1:3000')
  return hosts
}

/** Same-origin HTML posts only. Cross-origin JSON uses ring-config security.cors.allowedOrigins. */
function isSameOriginFormPost(request: Request): boolean {
  const allowed = allowedFormHosts(request)
  const originHost = hostFromUrl(request.headers.get('origin'))
  if (originHost) return allowed.has(originHost)
  const refererHost = hostFromUrl(request.headers.get('referer'))
  if (refererHost) return allowed.has(refererHost)
  return false
}

function contactRedirect(locale: Locale, query: Record<string, string>): NextResponse {
  const path = withLocalePath(locale, '/contact')
  const params = new URLSearchParams(query)
  return new NextResponse(null, {
    status: 303,
    headers: { Location: `${path}?${params.toString()}#contact-form` },
  })
}

function isFormContentType(contentType: string): boolean {
  return (
    contentType.includes('application/x-www-form-urlencoded') ||
    contentType.includes('multipart/form-data')
  )
}

async function handleFormPost(request: Request): Promise<NextResponse> {
  const form = await request.formData()
  const localeRaw = String(form.get('locale') || '').trim()
  const locale: Locale = isValidLocale(localeRaw) ? localeRaw : DEFAULT_LOCALE

  if (!isSameOriginFormPost(request)) {
    return contactRedirect(locale, { error: 'origin' })
  }

  const limit = rateLimit(`contact-api:${clientIp(request)}`, 5, 60_000)
  if (!limit.ok) {
    return contactRedirect(locale, { error: 'rate' })
  }

  const website = String(form.get('website') || '').trim()
  if (website) {
    return contactRedirect(locale, { sent: '1' })
  }

  const name = String(form.get('name') || '').trim()
  const email = String(form.get('email') || '').trim()
  const message = String(form.get('message') || '').trim()
  if (!name || !email || !message) {
    return contactRedirect(locale, { error: 'invalid' })
  }
  if (!/\S+@\S+\.\S+/.test(email)) {
    return contactRedirect(locale, { error: 'invalid' })
  }
  if (message.length > 4000) {
    return contactRedirect(locale, { error: 'invalid' })
  }

  const result = await submitPlatformContactInquiry({
    name,
    email,
    message,
    entityId: String(form.get('entityId') || 'contact_page'),
    entityName: String(form.get('entityName') || 'Contact Page'),
  })

  if (!result.success) {
    return contactRedirect(locale, { error: 'failed' })
  }
  return contactRedirect(locale, { sent: '1' })
}

async function handleJsonPost(request: Request): Promise<NextResponse> {
  const origin = request.headers.get('origin')
  if (origin && !allowedOrigins(request).has(origin)) {
    return json(request, { error: 'Origin not allowed' }, 403, origin)
  }

  const limit = rateLimit(`contact-api:${clientIp(request)}`, 5, 60_000)
  if (!limit.ok) {
    return json(request, { error: 'Too many requests. Please try again in a minute.' }, 429, origin)
  }

  let body: { email?: unknown; message?: unknown; website?: unknown }
  try {
    body = await request.json()
  } catch {
    return json(request, { error: 'Send an email and a message.' }, 400, origin)
  }

  if (typeof body.website === 'string' && body.website.trim()) {
    return json(request, { success: true }, 200, origin)
  }

  const email = typeof body.email === 'string' ? body.email.trim() : ''
  const message = typeof body.message === 'string' ? body.message.trim() : ''
  if (!email || !message) {
    return json(request, { error: 'Email and message are required.' }, 400, origin)
  }
  if (!/\S+@\S+\.\S+/.test(email)) {
    return json(request, { error: 'Please enter a valid email address.' }, 400, origin)
  }
  if (message.length > 4000) {
    return json(request, { error: 'Message is too long.' }, 400, origin)
  }

  const identity = getPlatformIdentity()
  const result = await submitPlatformContactInquiry({
    name: nameFromEmail(email),
    email,
    message,
    entityId: identity.domain || 'contact_page',
    entityName: identity.name,
  })

  if (!result.success) {
    return json(request, { error: result.error || 'Failed to send message. Please try again.' }, 500, origin)
  }
  return json(request, { success: true }, 200, origin)
}

/** JSON CORS origins come from ring-config. Form posts are the no-JS /contact path. */
export async function POST(request: Request) {
  await connection()
  const contentType = request.headers.get('content-type') || ''
  if (isFormContentType(contentType)) {
    return handleFormPost(request)
  }
  return handleJsonPost(request)
}
