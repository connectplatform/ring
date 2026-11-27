import { NextResponse, connection } from 'next/server'
import { requireCrmScope } from '@/features/email-crm/lib/admin-auth'
import { crmAuthErrorResponse } from '@/features/email-crm/lib/crm-route-helpers'
import { canAffordCrmAi, getCrmAiMarkup, getCrmAiSpendSince } from '@/features/email-crm/services/crm-billing'
import { CrmChannelService } from '@/features/email-crm/services/crm-channel-service'
import { creditBalanceService } from '@/features/wallet/services/credit-balance-service'

const DAY_MS = 24 * 60 * 60 * 1000

/** GET: the member's AI CRM billing card (balance, 30 day spend, paused mailboxes, markup). */
export async function GET() {
  await connection()
  const authResult = await requireCrmScope()
  if ('error' in authResult) return crmAuthErrorResponse(authResult)
  if (authResult.scope.kind !== 'owner') {
    return NextResponse.json({ markup: getCrmAiMarkup(), platform: true })
  }
  const ownerUserId = authResult.scope.ownerUserId
  const [balance, spend, channels] = await Promise.all([
    creditBalanceService.getUserCreditBalance(ownerUserId).catch(() => null),
    getCrmAiSpendSince(ownerUserId, new Date(Date.now() - 30 * DAY_MS)),
    CrmChannelService.list({ ownerUserId }),
  ])
  return NextResponse.json({
    balance: balance?.amount ?? '0',
    currency: balance?.main_currency ?? null,
    spend30d: spend,
    markup: getCrmAiMarkup(),
    pausedChannelIds: channels.filter((c) => c.status?.billingPaused).map((c) => c.id),
  })
}

/** POST: resume AI after a top-up (also resumes automatically on the next mail). */
export async function POST() {
  await connection()
  const authResult = await requireCrmScope()
  if ('error' in authResult) return crmAuthErrorResponse(authResult)
  if (authResult.scope.kind !== 'owner') {
    return NextResponse.json({ error: 'Members only' }, { status: 400 })
  }
  const ownerUserId = authResult.scope.ownerUserId
  if (!(await canAffordCrmAi(ownerUserId))) {
    return NextResponse.json({ error: 'Insufficient credits', code: 'insufficient_credit' }, { status: 402 })
  }
  const resumed = await CrmChannelService.resumeBilling(ownerUserId)
  return NextResponse.json({ resumed })
}
