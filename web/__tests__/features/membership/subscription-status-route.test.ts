/**
 * @jest-environment node
 *
 * GET /api/membership/subscription/status reports has_active_membership with the
 * shared entitlement rule (member role or above, or active/grace subscription).
 */
jest.mock('server-only', () => ({}))
jest.mock('next/server', () => ({
  NextResponse: {
    json: (body: unknown, init?: { status?: number }) => ({ status: init?.status ?? 200, body }),
  },
  connection: async () => {},
}))
jest.mock('@/lib/logger', () => ({ logger: { info: jest.fn(), error: jest.fn(), warn: jest.fn() } }))
const auth = jest.fn()
jest.mock('@/auth', () => ({ auth: () => auth() }))
const getSubscription = jest.fn()
jest.mock('@/lib/payments/subscription/subscription-conductor', () => ({
  SubscriptionConductor: { getSubscription: (...a: unknown[]) => getSubscription(...a) },
}))
jest.mock('@/features/wallet/services/credit-balance-service', () => ({
  creditBalanceService: { getUserCreditBalance: async () => ({ amount: '5', main_currency_equivalent: '5' }) },
}))

import { GET } from '@/app/api/membership/subscription/status/route'

type Res = { status: number; body: any }
async function call(role: string, sub: Record<string, unknown> | null): Promise<Res> {
  auth.mockResolvedValue({ user: { id: 'u-1', role } })
  getSubscription.mockResolvedValue(sub)
  return (await GET({} as any)) as unknown as Res
}

describe('subscription status entitlement', () => {
  it('admin-granted member without a subscription is entitled', async () => {
    const res = await call('member', null)
    expect(res.status).toBe(200)
    expect(res.body.user).toMatchObject({
      has_active_membership: true,
      membership_entitlement_reason: 'member_role',
      can_upgrade: false,
    })
    expect(res.body.subscription).toBeNull()
    expect(res.body.membership.upgrade_benefits).toEqual([])
  })

  it('subscriber with an active subscription is entitled', async () => {
    const res = await call('subscriber', { id: 's1', status: 'active' })
    expect(res.body.user).toMatchObject({ has_active_membership: true, membership_entitlement_reason: 'ok' })
  })

  it('subscriber with an expired subscription is not entitled', async () => {
    const res = await call('subscriber', { id: 's2', status: 'expired' })
    expect(res.body.user).toMatchObject({
      has_active_membership: false,
      membership_entitlement_reason: 'subscription_inactive',
      can_upgrade: true,
    })
    expect(res.body.actions.can_renew).toBe(true)
  })

  it('401 without a session', async () => {
    auth.mockResolvedValue(null)
    const res = (await GET({} as any)) as unknown as Res
    expect(res.status).toBe(401)
  })
})
