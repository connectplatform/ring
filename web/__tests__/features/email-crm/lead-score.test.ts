import { computeLeadScore, leadScoreSortKey } from '@/features/email-crm/pipeline/ai/lead-score'

describe('computeLeadScore', () => {
  it('scores buying intent with crm lead flag and first contact high', () => {
    const r = computeLeadScore({
      intent: 'pricing_inquiry',
      intentConfidence: 0.9,
      routeFlag: 'crm_email_lead',
      isFirstContact: true,
      sentiment: 'positive',
      urgency: 'high',
    })
    expect(r.score).toBeGreaterThanOrEqual(70)
    expect(r.score).toBeLessThanOrEqual(100)
    expect(r.reasons).toEqual(expect.arrayContaining(['route:crm_email_lead', 'first_contact']))
    expect(r.sortKey).toBe(leadScoreSortKey(r.score))
  })

  it('zeroes spam, newsletters and the OSINT queue', () => {
    expect(computeLeadScore({ intent: 'spam' }).score).toBe(0)
    expect(computeLeadScore({ intent: 'pricing_inquiry', routeFlag: 'spam_osint_queue' }).score).toBe(0)
    expect(computeLeadScore({ intent: 'newsletter_subscription' }).score).toBeLessThan(10)
  })

  it('ranks a buying lead above a support question', () => {
    const lead = computeLeadScore({ intent: 'pricing_inquiry', intentConfidence: 0.9 })
    const support = computeLeadScore({ intent: 'technical_support', intentConfidence: 0.9 })
    expect(lead.score).toBeGreaterThan(support.score)
  })

  it('penalises negative sentiment and low confidence', () => {
    const base = computeLeadScore({ intent: 'pricing_inquiry', intentConfidence: 0.9 })
    const neg = computeLeadScore({ intent: 'pricing_inquiry', intentConfidence: 0.9, sentiment: 'negative' })
    const unsure = computeLeadScore({ intent: 'pricing_inquiry', intentConfidence: 0.2 })
    expect(neg.score).toBeLessThan(base.score)
    expect(unsure.score).toBeLessThan(base.score)
  })

  it('keeps the score in 0..100 and the sort key text-sortable', () => {
    const max = computeLeadScore({
      intent: 'partnership',
      intentConfidence: 1,
      routeFlag: 'crm_email_lead',
      isFirstContact: true,
      sentiment: 'positive',
      urgency: 'critical',
    })
    expect(max.score).toBeLessThanOrEqual(100)
    expect(leadScoreSortKey(5)).toBe('005')
    expect(leadScoreSortKey(42)).toBe('042')
    expect(leadScoreSortKey(100)).toBe('100')
    expect(['100', '042', '005'].sort()).toEqual(['005', '042', '100'])
  })
})
