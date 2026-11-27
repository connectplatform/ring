import { NextRequest, NextResponse, connection } from 'next/server'
import { requireCrmScope } from '@/features/email-crm/lib/admin-auth'
import { crmAuthErrorResponse, crmNotFound, loadThreadInScope } from '@/features/email-crm/lib/crm-route-helpers'
import { narrowChannelId, scopeFilter } from '@/features/email-crm/lib/crm-scope'
import { EmailThreadService, type EmailThreadStatus } from '@/features/email-crm/services/email-thread-service'

const THREAD_STATUSES = new Set<EmailThreadStatus>(['new', 'ongoing', 'waiting', 'resolved'])

export async function GET(req: NextRequest) {
  await connection()

  const authResult = await requireCrmScope()
  if ('error' in authResult) return crmAuthErrorResponse(authResult)
  const { scope } = authResult

  const url = new URL(req.url)
  const statusRaw = url.searchParams.get('status') as EmailThreadStatus | null
  const status = statusRaw && THREAD_STATUSES.has(statusRaw) ? statusRaw : undefined
  const sourceChannel = url.searchParams.get('sourceChannel') || undefined
  const routeFlagRaw = url.searchParams.get('routeFlag') || undefined
  const routeFlag =
    routeFlagRaw === 'crm_email_lead' || routeFlagRaw === 'spam_osint_queue'
      ? routeFlagRaw
      : undefined
  const hasUnsubscribeUrl = url.searchParams.get('hasUnsubscribeUrl') === '1'
  const channelId = narrowChannelId(scope, url.searchParams.get('channelId'))
  if (channelId === null) return NextResponse.json({ threads: [] })
  const minLeadScoreRaw = Number(url.searchParams.get('minLeadScore'))
  // Platform admins may narrow to one member: ?ownerUserId=
  const ownerParam = authResult.isPlatformAdmin ? url.searchParams.get('ownerUserId') || undefined : undefined

  const threads = await EmailThreadService.listThreads({
    ...scopeFilter(scope),
    ...(ownerParam ? { ownerUserId: ownerParam } : {}),
    status,
    sourceChannel,
    routeFlag,
    channelId,
    hasUnsubscribeUrl: hasUnsubscribeUrl || undefined,
    minLeadScore: Number.isFinite(minLeadScoreRaw) && minLeadScoreRaw > 0 ? minLeadScoreRaw : undefined,
    orderByLeadScore: url.searchParams.get('sort') === 'leadScore',
    limit: 100,
  })

  return NextResponse.json({ threads })
}

export async function PATCH(req: NextRequest) {
  await connection()

  const authResult = await requireCrmScope()
  if ('error' in authResult) return crmAuthErrorResponse(authResult)

  const body = await req.json().catch(() => null)
  if (!body?.id || !body?.status || !THREAD_STATUSES.has(body.status)) {
    return NextResponse.json({ error: 'id and status required' }, { status: 400 })
  }

  const thread = await loadThreadInScope(String(body.id), authResult.scope)
  if (!thread) return crmNotFound('Thread not found')

  const updated = await EmailThreadService.updateStatus(thread.id, body.status)
  if (!updated) return crmNotFound('Thread not found')
  return NextResponse.json({ success: true })
}
