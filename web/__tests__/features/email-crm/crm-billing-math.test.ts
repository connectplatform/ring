import {
  computeCrmChargeCredits,
  crmBillingReferenceId,
  formatCredits,
  parsePositiveNumber,
} from '@/features/email-crm/lib/crm-billing-math'
import {
  decryptCrmSecret,
  encryptCrmSecret,
  isCrmSecretKeyConfigured,
} from '@/features/email-crm/lib/crm-secrets'

describe('AI CRM billing math', () => {
  it('charges actual cost x markup in credits', () => {
    expect(computeCrmChargeCredits({ costUsd: 0.01, markup: 2, creditsPerUsd: 1 })).toBeCloseTo(0.02, 6)
    expect(computeCrmChargeCredits({ costUsd: 0.01, markup: 3, creditsPerUsd: 40 })).toBeCloseTo(1.2, 6)
  })

  it('applies the minimum charge, never charges for zero cost', () => {
    expect(computeCrmChargeCredits({ costUsd: 0, markup: 2, creditsPerUsd: 1 })).toBe(0)
    expect(computeCrmChargeCredits({ costUsd: -1, markup: 2, creditsPerUsd: 1 })).toBe(0)
    expect(computeCrmChargeCredits({ costUsd: 0.0000001, markup: 2, creditsPerUsd: 1, minCharge: 0.001 })).toBe(0.001)
  })

  it('rounds up to 4 decimals and formats', () => {
    expect(computeCrmChargeCredits({ costUsd: 0.000123, markup: 2, creditsPerUsd: 1 })).toBe(0.0003)
    expect(formatCredits(0.0003)).toMatch(/^0\.0003/)
  })

  it('parses env numbers safely', () => {
    expect(parsePositiveNumber('2.5', 2)).toBe(2.5)
    expect(parsePositiveNumber('abc', 2)).toBe(2)
    expect(parsePositiveNumber('-1', 2)).toBe(2)
    expect(parsePositiveNumber(undefined, 2)).toBe(2)
  })

  it('makes billing idempotent per message and operation', () => {
    expect(crmBillingReferenceId('ch-a:<m1@x>', 'intent_classification')).toBe(
      crmBillingReferenceId('ch-a:<m1@x>', 'intent_classification'),
    )
    expect(crmBillingReferenceId('ch-a:<m1@x>', 'intent_classification')).not.toBe(
      crmBillingReferenceId('ch-a:<m1@x>', 'response_generation'),
    )
  })
})

describe('mail credential encryption', () => {
  const prev = process.env.EMAIL_CRM_SECRET_KEY
  afterAll(() => {
    if (prev === undefined) delete process.env.EMAIL_CRM_SECRET_KEY
    else process.env.EMAIL_CRM_SECRET_KEY = prev
  })

  it('needs a 32+ char key', () => {
    process.env.EMAIL_CRM_SECRET_KEY = 'short'
    expect(isCrmSecretKeyConfigured()).toBe(false)
    expect(() => encryptCrmSecret('x')).toThrow()
  })

  it('round-trips without storing plaintext', () => {
    process.env.EMAIL_CRM_SECRET_KEY = 'test-only-key-0123456789abcdef-0123456789'
    const enc = encryptCrmSecret('app-password-123')
    expect(enc).not.toContain('app-password-123')
    expect(decryptCrmSecret(enc)).toBe('app-password-123')
  })
})
