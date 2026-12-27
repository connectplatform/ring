import 'server-only'
import { NextResponse } from 'next/server'
import { requireEmailAdmin } from '@/features/email-crm/lib/admin-auth'
import { isCrmCampaignsEnabled } from '@/lib/ring-config-core'
import { isMissingTableError } from './db-errors'

export { isMissingTableError }

export type CrmAdminGateResult =
  | { ok: true; adminId: string; userId: string; response?: undefined }
  | { ok: false; response: NextResponse; adminId?: undefined; userId?: undefined }

/** Platform admin + feature gate for /api/admin/crm/* campaign routes. */
export async function requireCrmCampaignsAdmin(): Promise<CrmAdminGateResult> {
  if (!isCrmCampaignsEnabled()) {
    return {
      ok: false,
      response: NextResponse.json(
        { error: 'CRM Campaign Tracker is not enabled on this platform' },
        { status: 404 }
      ),
    }
  }
  const authResult = await requireEmailAdmin()
  if ('error' in authResult) {
    return {
      ok: false,
      response: NextResponse.json({ error: authResult.error }, { status: authResult.status }),
    }
  }
  const u = authResult.session.user as { id?: string; email?: string | null }
  const userId = String(u.id || u.email || 'admin')
  const adminId = String(u.email || u.id || 'admin')
  return { ok: true, adminId, userId }
}

export function crmRouteError(err: unknown): NextResponse {
  if (isMissingTableError(err)) {
    return NextResponse.json(
      {
        error: 'CRM campaign tables not initialized (migration 063 pending)',
        code: 'migration_pending',
      },
      { status: 503 }
    )
  }
  const msg = err instanceof Error ? err.message : String(err)
  return NextResponse.json({ error: msg }, { status: 500 })
}
