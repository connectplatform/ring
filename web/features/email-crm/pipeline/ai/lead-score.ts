/**
 * Rule-based lead score (0-100), no LLM call.
 *
 * Inputs: intent (and its priority), crm-ops route flag, first contact, and
 * sentiment / urgency. Stored on the thread as `leadScore`, `leadScoreReasons`
 * and `leadScoreSort` (zero-padded text so JSONB text comparison sorts right).
 */

export const LEAD_SCORE_VERSION = 1

type Priority = 'low' | 'normal' | 'high' | 'urgent'

/** Mirrors IntentClassifier.getSuggestedResponseType priorities (kept pure here). */
const INTENT_PRIORITY: Record<string, Priority> = {
  pricing_inquiry: 'high',
  technical_support: 'normal',
  feature_request: 'low',
  bug_report: 'high',
  partnership: 'high',
  documentation_help: 'normal',
  getting_started: 'normal',
  account_issue: 'high',
  billing_question: 'high',
  general_inquiry: 'normal',
  feedback: 'low',
  demo_request: 'high',
  enterprise_inquiry: 'urgent',
  complaint: 'urgent',
  spam: 'low',
  newsletter_subscription: 'low',
  vendor_offer_ring_relevant: 'normal',
  vendor_offer_irrelevant: 'low',
  unknown: 'normal',
}

/** Intents that are never leads. */
const NON_LEAD_INTENTS = new Set(['spam', 'newsletter_subscription', 'vendor_offer_irrelevant'])

/** Buying signals. */
const BUYING_INTENTS = new Set([
  'pricing_inquiry',
  'demo_request',
  'enterprise_inquiry',
  'partnership',
  'getting_started',
])

const PRIORITY_POINTS: Record<Priority, number> = { low: 5, normal: 15, high: 30, urgent: 40 }

export interface LeadScoreInput {
  intent?: string | null
  intentConfidence?: number | null
  routeFlag?: string | null
  isFirstContact?: boolean
  sentiment?: string | null
  urgency?: string | null
  customerSatisfaction?: string | null
}

export interface LeadScore {
  score: number
  reasons: string[]
  sortKey: string
  version: number
}

export function leadScoreSortKey(score: number): string {
  const clamped = Math.max(0, Math.min(100, Math.round(score)))
  return String(clamped).padStart(3, '0')
}

export function computeLeadScore(input: LeadScoreInput): LeadScore {
  const intent = (input.intent || 'unknown').trim() || 'unknown'
  const reasons: string[] = []

  if (input.routeFlag === 'spam_osint_queue' || NON_LEAD_INTENTS.has(intent)) {
    reasons.push(input.routeFlag === 'spam_osint_queue' ? 'route:spam_osint_queue' : `intent:${intent}:not_a_lead`)
    return { score: 0, reasons, sortKey: leadScoreSortKey(0), version: LEAD_SCORE_VERSION }
  }

  let score = 0
  const priority = INTENT_PRIORITY[intent] ?? 'normal'
  score += PRIORITY_POINTS[priority]
  reasons.push(`intent:${intent}:${priority}`)

  if (BUYING_INTENTS.has(intent)) {
    score += 20
    reasons.push('buying_signal')
  }

  if (input.routeFlag === 'crm_email_lead') {
    score += 20
    reasons.push('route:crm_email_lead')
  }

  if (input.isFirstContact) {
    score += 10
    reasons.push('first_contact')
  }

  const sentiment = (input.sentiment || '').toLowerCase()
  if (sentiment === 'positive') {
    score += 5
    reasons.push('sentiment:positive')
  } else if (sentiment === 'frustrated' || sentiment === 'negative') {
    score -= 5
    reasons.push(`sentiment:${sentiment}`)
  }

  const urgency = (input.urgency || '').toLowerCase()
  if (urgency === 'critical') {
    score += 15
    reasons.push('urgency:critical')
  } else if (urgency === 'high') {
    score += 10
    reasons.push('urgency:high')
  }

  if (typeof input.intentConfidence === 'number' && input.intentConfidence < 0.5) {
    score -= 10
    reasons.push('low_intent_confidence')
  }

  const clamped = Math.max(0, Math.min(100, Math.round(score)))
  return { score: clamped, reasons, sortKey: leadScoreSortKey(clamped), version: LEAD_SCORE_VERSION }
}
