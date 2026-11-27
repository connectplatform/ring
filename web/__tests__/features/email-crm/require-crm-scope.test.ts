/**
 * @jest-environment node
 *
 * Session gate for /api/admin/email/*: admin = platform scope, entitled member = own scope.
 */
jest.mock('server-only', () => ({}))

const auth = jest.fn()
jest.mock('@/auth', () => ({ auth: () => auth() }))
const enabled = jest.fn(() => true)
jest.mock('@/features/email-crm/services/crm-channel-service', () => ({
  memberChannelsEnabled: () => enabled(),
}))
const getMembershipEntitlement = jest.fn()
jest.mock('@/features/membership/services/membership-entitlement', () => ({
  getMembershipEntitlement: (...a: unknown[]) => getMembershipEntitlement(...a),
}))

import { requireCrmScope } from '@/features/email-crm/lib/admin-auth'

describe('requireCrmScope', () => {
  beforeEach(() => {
    auth.mockReset()
    enabled.mockReturnValue(true)
    getMembershipEntitlement.mockReset()
  })

  it('401 without a session', async () => {
    auth.mockResolvedValue(null)
    expect(await requireCrmScope()).toMatchObject({ status: 401 })
  })

  it('platform admin gets platform scope without a membership lookup', async () => {
    auth.mockResolvedValue({ user: { id: 'adm', role: 'admin' } })
    const r = await requireCrmScope()
    expect(r).toMatchObject({ scope: { kind: 'platform' }, isPlatformAdmin: true })
    expect(getMembershipEntitlement).not.toHaveBeenCalled()
  })

  it('entitled member gets their own owner scope', async () => {
    auth.mockResolvedValue({ user: { id: 'user-a', role: 'member' } })
    getMembershipEntitlement.mockResolvedValue({ entitled: true, reason: 'ok' })
    const r = await requireCrmScope()
    expect(r).toMatchObject({ scope: { kind: 'owner', ownerUserId: 'user-a' }, isPlatformAdmin: false })
    expect(getMembershipEntitlement).toHaveBeenCalledWith('user-a', 'member')
  })

  it('lapsed member is refused (data kept, access paused)', async () => {
    auth.mockResolvedValue({ user: { id: 'user-a', role: 'member' } })
    getMembershipEntitlement.mockResolvedValue({ entitled: false, reason: 'subscription_inactive' })
    expect(await requireCrmScope()).toMatchObject({ status: 403, code: 'membership_required' })
  })

  it('roles below member are refused', async () => {
    auth.mockResolvedValue({ user: { id: 'v', role: 'subscriber' } })
    expect(await requireCrmScope()).toMatchObject({ status: 403, code: 'membership_required' })
    expect(getMembershipEntitlement).not.toHaveBeenCalled()
  })

  it('feature switch off refuses members', async () => {
    enabled.mockReturnValue(false)
    auth.mockResolvedValue({ user: { id: 'user-a', role: 'member' } })
    expect(await requireCrmScope()).toMatchObject({ status: 403, code: 'feature_disabled' })
  })
})
