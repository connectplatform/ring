/**
 * @jest-environment node
 *
 * Opening a vendor store needs the same membership entitlement as the member AI CRM.
 */
jest.mock('server-only', () => ({}))

const auth = jest.fn()
jest.mock('@/auth', () => ({ auth: () => auth() }))
const localizedRedirect = jest.fn(() => {
  throw new Error('NEXT_REDIRECT')
})
jest.mock('@/lib/i18n-server-redirect', () => ({ localizedRedirect: (...a: unknown[]) => localizedRedirect(...(a as [])) }))
jest.mock('@/lib/file', () => ({ file: () => ({ upload: jest.fn(), delete: jest.fn() }) }))
jest.mock('@/lib/file/derivatives-profile', () => ({ ringbaseDerivativeUploadOptions: () => ({}) }))
const createDoc = jest.fn(async () => ({ success: true }))
const updateDoc = jest.fn(async () => ({ success: true }))
jest.mock('@/lib/database', () => ({ db: () => ({ createDoc, updateDoc, readDoc: jest.fn() }) }))
const getVendorEntity = jest.fn(async () => null)
jest.mock('@/features/entities/services/vendor-entity', () => ({ getVendorEntity: () => getVendorEntity() }))
jest.mock('@/features/store/services/vendor-lifecycle', () => ({ createVendorProfile: jest.fn() }))
jest.mock('@/features/store/lib/product-document', () => ({}))
jest.mock('@/lib/zod/store-product', () => ({}))
jest.mock('@/lib/ring-oracle', () => ({}))
jest.mock('@/features/store/constants/collections', () => ({ STORE_COLLECTIONS: {} }))
jest.mock('@/features/generative-media/parse-product-images', () => ({}))
jest.mock('@/features/generative-media/types', () => ({}))
jest.mock('@/features/curtain/lib/advertise', () => ({}))
jest.mock('@/features/store/services/vendor-profile', () => ({}))
jest.mock('@/features/store/lib/product-research-form', () => ({}))
jest.mock('@/features/store/niche/parse-niche-fields', () => ({}))
jest.mock('@/lib/ring-config-core', () => ({}))
jest.mock('@/features/store/lib/product-nodus-wiki', () => ({}))
jest.mock('next-intl/server', () => ({
  getTranslations: async ({ namespace }: { namespace: string }) => (key: string) => `${namespace}.${key}`,
}))
const getMembershipEntitlement = jest.fn()
jest.mock('@/features/membership/services/membership-entitlement', () => ({
  getMembershipEntitlement: (...a: unknown[]) => getMembershipEntitlement(...a),
}))
const hasFeature = jest.fn(async () => false)
jest.mock('@/features/nft-gates/gate-resolver', () => ({
  hasFeature: (...a: unknown[]) => hasFeature(...a),
}))

import { createVendorStore } from '@/app/_actions/vendor-actions'

function form(): FormData {
  const f = new FormData()
  f.set('locale', 'en')
  f.set('storeSlug', 'my-store')
  f.set('storeName', 'My Store')
  f.set('storeDescription', 'Good things')
  f.set('storeCategories', JSON.stringify(['food']))
  return f
}

describe('createVendorStore membership gate', () => {
  beforeEach(() => {
    createDoc.mockClear()
    updateDoc.mockClear()
    getMembershipEntitlement.mockReset()
    hasFeature.mockReset()
    hasFeature.mockResolvedValue(false)
    auth.mockResolvedValue({ user: { id: 'u-1', role: 'subscriber' } })
  })

  it('refuses a non-entitled user with a translated message and code', async () => {
    getMembershipEntitlement.mockResolvedValue({ entitled: false, reason: 'no_subscription' })
    const res = await createVendorStore(null, form())
    expect(res).toEqual({
      error: 'vendor.startPage.membershipGate.error',
      code: 'membership_required',
    })
    expect(getMembershipEntitlement).toHaveBeenCalledWith('u-1', 'subscriber')
    expect(createDoc).not.toHaveBeenCalled()
  })

  it('creates the store for an entitled member and keeps the role untouched', async () => {
    auth.mockResolvedValue({ user: { id: 'u-2', role: 'member' } })
    getMembershipEntitlement.mockResolvedValue({ entitled: true, reason: 'member_role' })
    await createVendorStore(null, form())
    expect(createDoc).toHaveBeenCalledWith('entities', expect.objectContaining({ storeSlug: 'my-store' }), expect.anything())
    expect(updateDoc).not.toHaveBeenCalledWith('users', expect.anything(), expect.anything())
    expect(localizedRedirect).toHaveBeenCalledWith({ locale: 'en', href: '/vendor/dashboard' })
    expect(hasFeature).not.toHaveBeenCalled()
  })

  it('treats a grace-period membership as enough to open the store', async () => {
    getMembershipEntitlement.mockResolvedValue({ entitled: true, reason: 'grace_period' })
    await createVendorStore(null, form())
    expect(createDoc).toHaveBeenCalled()
    expect(hasFeature).not.toHaveBeenCalled()
  })

  it.each(['vendor.deed', 'vendor.license.annual', 'vendor.license.quarterly'] as const)(
    'opens the store when %s is staked',
    async (feature) => {
      getMembershipEntitlement.mockResolvedValue({ entitled: false, reason: 'no_subscription' })
      hasFeature.mockImplementation(async (_userId: unknown, asked: unknown) => asked === feature)
      await createVendorStore(null, form())
      expect(createDoc).toHaveBeenCalled()
    },
  )

  it('does not treat an owned but unstaked deed as a stake', async () => {
    getMembershipEntitlement.mockResolvedValue({ entitled: false, reason: 'no_subscription' })
    hasFeature.mockResolvedValue(false)
    const res = await createVendorStore(null, form())
    expect(res).toEqual({
      error: 'vendor.startPage.membershipGate.error',
      code: 'membership_required',
    })
    expect(hasFeature).toHaveBeenCalledWith('u-1', 'vendor.deed')
    expect(createDoc).not.toHaveBeenCalled()
  })
})
