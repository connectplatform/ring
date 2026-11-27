import 'server-only'

import { db } from '@/lib/database'
import { logger } from '@/lib/logger'
import { WalletConductor } from '@/features/wallet/conductor/wallet-conductor'
import { creditBalanceService } from '@/features/wallet/services/credit-balance-service'
import {
  computeCrmChargeCredits,
  crmBillingReferenceId,
  DEFAULT_EMAIL_CRM_AI_MARKUP,
  DEFAULT_EMAIL_CRM_MIN_CHARGE,
  formatCredits,
  parsePositiveNumber,
} from '@/features/email-crm/lib/crm-billing-math'

export const EMAIL_CRM_USAGE_COLLECTION = 'email_crm_usage'

export function getCrmAiMarkup(): number {
  return parsePositiveNumber(process.env.EMAIL_CRM_AI_MARKUP, DEFAULT_EMAIL_CRM_AI_MARKUP)
}

function getMinCharge(): number {
  return parsePositiveNumber(process.env.EMAIL_CRM_MIN_CHARGE, DEFAULT_EMAIL_CRM_MIN_CHARGE)
}

/**
 * Credits per 1 USD of AI cost. EMAIL_CRM_CREDITS_PER_USD wins; otherwise derived
 * from ring-config: 1 credit = creditBalanceUnitToMainCurrency main units,
 * 1 main unit = mainCurrencyToUsd USD.
 */
export async function getCreditsPerUsd(): Promise<number> {
  const explicit = parsePositiveNumber(process.env.EMAIL_CRM_CREDITS_PER_USD, 0)
  if (explicit > 0) return explicit
  try {
    const { getCreditUnitToMainCurrencyRate, getMainCurrencyToUsdRate } = await import(
      '@/lib/ring-config-core'
    )
    const creditToMain = getCreditUnitToMainCurrencyRate()
    const mainToUsd = getMainCurrencyToUsdRate()
    const usdPerCredit = creditToMain * mainToUsd
    if (Number.isFinite(usdPerCredit) && usdPerCredit > 0) return 1 / usdPerCredit
  } catch {
    /* fall back to 1:1 */
  }
  return 1
}

/** Cheap pre-check before any AI step for a member channel. */
export async function canAffordCrmAi(ownerUserId: string): Promise<boolean> {
  try {
    return await creditBalanceService.hasSufficientBalance(ownerUserId, formatCredits(getMinCharge()))
  } catch {
    return false
  }
}

export interface CrmAiUsageRow extends Record<string, unknown> {
  ownerUserId: string
  channelId: string | null
  threadId: string | null
  messageKey: string
  operation: string
  model: string
  inputTokens: number
  outputTokens: number
  costUsd: number
  markup: number
  creditsPerUsd: number
  creditAmount: string
  transactionId?: string
  referenceId: string
  createdAt: string
}

export type CrmBillResult =
  | { ok: true; charged: string; transactionId?: string; duplicate?: boolean }
  | { ok: false; reason: 'insufficient_credit' | 'error'; error?: string }

/**
 * Charge the member for one AI call: actual cost x markup, idempotent per
 * (message, operation). Never called for platform channels.
 */
export async function billCrmAiUsage(params: {
  ownerUserId: string
  channelId?: string | null
  threadId?: string | null
  messageKey: string
  operation: string
  model: string
  inputTokens: number
  outputTokens: number
  costUsd: number
}): Promise<CrmBillResult> {
  const referenceId = crmBillingReferenceId(params.messageKey, params.operation)
  try {
    const existing = await db().readDoc<CrmAiUsageRow>(EMAIL_CRM_USAGE_COLLECTION, referenceId)
    if (existing.success && existing.data) {
      return { ok: true, charged: existing.data.creditAmount, transactionId: existing.data.transactionId, duplicate: true }
    }
  } catch {
    /* table missing: continue, spend still carries referenceId */
  }

  const markup = getCrmAiMarkup()
  const creditsPerUsd = await getCreditsPerUsd()
  const credits = computeCrmChargeCredits({
    costUsd: params.costUsd,
    markup,
    creditsPerUsd,
    minCharge: getMinCharge(),
  })
  if (credits <= 0) return { ok: true, charged: '0' }
  const amount = formatCredits(credits)

  const spend = await WalletConductor.spendCredits({
    userId: params.ownerUserId,
    amount,
    description: `AI CRM ${params.operation}`,
    referenceId,
    type: 'payment',
    metadata: {
      type: 'payment',
      emailCrm: true,
      operation: params.operation,
      channelId: params.channelId ?? null,
      threadId: params.threadId ?? null,
      model: params.model,
      costUsd: params.costUsd,
      markup,
    },
  })
  if (!spend.success) {
    const insufficient = /insufficient/i.test(spend.error || '')
    return { ok: false, reason: insufficient ? 'insufficient_credit' : 'error', error: spend.error }
  }

  const row: CrmAiUsageRow = {
    ownerUserId: params.ownerUserId,
    channelId: params.channelId ?? null,
    threadId: params.threadId ?? null,
    messageKey: params.messageKey,
    operation: params.operation,
    model: params.model,
    inputTokens: params.inputTokens,
    outputTokens: params.outputTokens,
    costUsd: params.costUsd,
    markup,
    creditsPerUsd,
    creditAmount: amount,
    transactionId: spend.transactionId,
    referenceId,
    createdAt: new Date().toISOString(),
  }
  try {
    await db().createDoc(EMAIL_CRM_USAGE_COLLECTION, row, { id: referenceId })
  } catch (error) {
    logger.warn('[CrmBilling] usage ledger write failed', { referenceId, error: (error as Error).message })
  }
  return { ok: true, charged: amount, transactionId: spend.transactionId }
}

/** Sum of member AI spend since a date (settings page billing card). */
export async function getCrmAiSpendSince(ownerUserId: string, since: Date): Promise<{ credits: number; calls: number }> {
  const result = await db().queryDocs<CrmAiUsageRow>({
    collection: EMAIL_CRM_USAGE_COLLECTION,
    filters: [
      { field: 'ownerUserId', operator: '=', value: ownerUserId },
      { field: 'createdAt', operator: '>=', value: since.toISOString() },
    ],
    pagination: { limit: 5000 },
  })
  const rows = result.success && result.data ? result.data : []
  return {
    credits: rows.reduce((sum, r) => sum + (Number(r.creditAmount) || 0), 0),
    calls: rows.length,
  }
}
