/**
 * Member AI CRM billing math (pure).
 *
 * charge (credits) = actual AI cost (USD, tokens x model price) x markup x credits-per-USD,
 * rounded UP to 4 decimals, never below the minimum charge.
 */

export const DEFAULT_EMAIL_CRM_AI_MARKUP = 2
export const DEFAULT_EMAIL_CRM_MIN_CHARGE = 0.0001

export function parsePositiveNumber(raw: string | undefined | null, fallback: number): number {
  const n = Number(String(raw ?? '').trim())
  return Number.isFinite(n) && n > 0 ? n : fallback
}

export function computeCrmChargeCredits(params: {
  costUsd: number
  markup: number
  creditsPerUsd: number
  minCharge?: number
}): number {
  const cost = Number(params.costUsd)
  if (!Number.isFinite(cost) || cost <= 0) return 0
  const markup = params.markup > 0 ? params.markup : DEFAULT_EMAIL_CRM_AI_MARKUP
  const perUsd = params.creditsPerUsd > 0 ? params.creditsPerUsd : 1
  const raw = cost * markup * perUsd
  const rounded = Math.ceil(raw * 10_000 - 1e-9) / 10_000
  const min = params.minCharge && params.minCharge > 0 ? params.minCharge : DEFAULT_EMAIL_CRM_MIN_CHARGE
  return Math.max(rounded, min)
}

export function formatCredits(amount: number): string {
  return amount.toFixed(4).replace(/0+$/, '').replace(/\.$/, '') || '0'
}

/** Idempotency key: one charge per message per AI operation. */
export function crmBillingReferenceId(messageKey: string, operation: string): string {
  return `email-crm:${messageKey}:${operation}`.slice(0, 240)
}
