import 'server-only'
import { NextResponse } from 'next/server'
import { requireEmailAdmin } from '@/features/email-crm/lib/admin-auth'
import { getNewsletterConfig } from './newsletter-runtime-config'
import { isCronAuthorized } from './cron-auth'

/** Platform admin + feature gate for /api/admin/newsletter/*. */
export async function requireNewsletterAdmin(): Promise<
  { ok: true; adminId: string } | { ok: false; response: NextResponse }
> {
  const a = await requireEmailAdmin()
  if ('error' in a) return { ok: false, response: NextResponse.json({ error: a.error }, { status: a.status }) }
  if (!getNewsletterConfig().enabled) {
    return { ok: false, response: NextResponse.json({ error: 'Newsletter is not enabled on this platform' }, { status: 404 }) }
  }
  const u = a.session.user as { id?: string; email?: string | null }
  return { ok: true, adminId: String(u.email || u.id || 'admin') }
}

export function cronAuthorized(request: Request): boolean {
  return isCronAuthorized(request.headers.get('authorization'), process.env.CRON_SECRET)
}
