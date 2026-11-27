/**
 * @jest-environment node
 */
jest.mock('server-only', () => ({}))

const getSubscription = jest.fn()
jest.mock('@/lib/payments/subscription/subscription-conductor', () => ({
  SubscriptionConductor: { getSubscription: (...args: unknown[]) => getSubscription(...args) },
}))
const findDocById = jest.fn()
jest.mock('@/lib/database', () => ({ db: () => ({ findDocById: (...a: unknown[]) => findDocById(...a) }) }))

import {
  ENTITLED_SUBSCRIPTION_STATUSES,
  evaluateMembershipEntitlement,
  isEntitledSubscriptionStatus,
} from '@/features/membership/lib/membership-entitlement'
import {
  getMembershipEntitlement,
  getMembershipEntitlementByUserId,
  hasActiveMembership,
} from '@/features/membership/services/membership-entitlement'

describe('membership entitlement (shared store + AI CRM gate)', () => {
  beforeEach(() => {
    getSubscription.mockReset()
    findDocById.mockReset()
  })

  it('entitles only active and grace_period', () => {
    expect([...ENTITLED_SUBSCRIPTION_STATUSES]).toEqual(['active', 'grace_period'])
    expect(isEntitledSubscriptionStatus('active')).toBe(true)
    expect(isEntitledSubscriptionStatus('grace_period')).toBe(true)
    for (const s of ['inactive', 'expired', 'cancelled', 'suspended', '', null, undefined]) {
      expect(isEntitledSubscriptionStatus(s as string)).toBe(false)
    }
  })

  it('member role alone entitles (admin-granted members without a subscription)', () => {
    expect(evaluateMembershipEntitlement({ userId: 'u', role: 'member', subscriptionStatus: null })).toEqual({
      entitled: true,
      reason: 'member_role',
      subscriptionStatus: null,
    })
    expect(evaluateMembershipEntitlement({ userId: 'u', role: 'MEMBER', subscriptionStatus: null }).entitled).toBe(true)
    expect(evaluateMembershipEntitlement({ userId: 'u', role: 'member', subscriptionStatus: 'expired' }).entitled).toBe(
      true,
    )
    for (const role of ['confidential', 'admin', 'superadmin']) {
      expect(evaluateMembershipEntitlement({ userId: 'u', role, subscriptionStatus: null }).entitled).toBe(true)
    }
    expect(evaluateMembershipEntitlement({ userId: '', role: 'member', subscriptionStatus: 'active' }).reason).toBe(
      'not_signed_in',
    )
  })

  it('active or grace subscription entitles below member role; otherwise refused', () => {
    expect(evaluateMembershipEntitlement({ userId: 'u', role: 'subscriber', subscriptionStatus: 'active' })).toEqual({
      entitled: true,
      reason: 'ok',
      subscriptionStatus: 'active',
    })
    expect(
      evaluateMembershipEntitlement({ userId: 'u', role: 'subscriber', subscriptionStatus: 'grace_period' }).entitled,
    ).toBe(true)
    expect(evaluateMembershipEntitlement({ userId: 'u', role: 'subscriber', subscriptionStatus: null }).reason).toBe(
      'no_subscription',
    )
    expect(evaluateMembershipEntitlement({ userId: 'u', role: 'visitor', subscriptionStatus: 'expired' }).reason).toBe(
      'subscription_inactive',
    )
  })

  it('skips the subscription read for member+ roles', async () => {
    const r = await getMembershipEntitlement('granted-1', 'member')
    expect(r).toMatchObject({ entitled: true, reason: 'member_role' })
    expect(await hasActiveMembership('adm-1', 'admin')).toBe(true)
    expect(getSubscription).not.toHaveBeenCalled()
  })

  it('reads the latest subscription for roles below member', async () => {
    getSubscription.mockResolvedValueOnce({ status: 'grace_period' })
    expect(await hasActiveMembership('s-1', 'subscriber')).toBe(true)
    getSubscription.mockResolvedValueOnce({ status: 'cancelled' })
    const lapsed = await getMembershipEntitlement('s-2', 'subscriber')
    expect(lapsed).toMatchObject({ entitled: false, reason: 'subscription_inactive' })
    getSubscription.mockResolvedValueOnce(null)
    expect((await getMembershipEntitlement('s-3', 'subscriber')).reason).toBe('no_subscription')
  })

  it('fails closed when the subscription read throws', async () => {
    getSubscription.mockRejectedValueOnce(new Error('relation does not exist'))
    expect(await getMembershipEntitlement('s-9', 'subscriber')).toMatchObject({ entitled: false, reason: 'no_subscription' })
  })

  it('resolves the role from users when only the id is known', async () => {
    findDocById.mockResolvedValueOnce({ success: true, data: { role: 'member' } })
    expect((await getMembershipEntitlementByUserId('m-4')).entitled).toBe(true)
    findDocById.mockResolvedValueOnce({ success: true, data: { role: 'subscriber' } })
    getSubscription.mockResolvedValueOnce({ status: 'expired' })
    expect((await getMembershipEntitlementByUserId('lapsed-1')).entitled).toBe(false)
    findDocById.mockResolvedValueOnce({ success: false })
    getSubscription.mockResolvedValueOnce(null)
    expect((await getMembershipEntitlementByUserId('ghost')).entitled).toBe(false)
  })
})
