/**
 * @jest-environment node
 */
const authMock = jest.fn()
const getVendorEntity = jest.fn()
const getProductsByVendor = jest.fn()
const readDoc = jest.fn()
const userDocumentExists = jest.fn()
const localizedRedirect = jest.fn()

jest.mock('next/server', () => ({
  connection: jest.fn(async () => undefined),
}))
jest.mock('next/headers', () => ({
  headers: jest.fn(async () => new Headers()),
}))
jest.mock('@/auth', () => ({ auth: () => authMock() }))
jest.mock('@/lib/logger', () => ({
  logger: { info: jest.fn(), warn: jest.fn(), error: jest.fn() },
}))
jest.mock('@/features/entities/services/vendor-entity', () => ({
  getVendorEntity: (...args: unknown[]) => getVendorEntity(...args),
}))
jest.mock('@/app/_actions/store-erp', () => ({
  getProductsByVendor: (...args: unknown[]) => getProductsByVendor(...args),
}))
jest.mock('@/lib/database', () => ({
  db: () => ({ readDoc: (...args: unknown[]) => readDoc(...args) }),
}))
jest.mock('@/features/auth/services/user-migration', () => ({
  userMigrationService: {
    userDocumentExists: (...args: unknown[]) => userDocumentExists(...args),
    ensureUserDocument: jest.fn(async () => undefined),
  },
}))
jest.mock('@/features/store/lib/merchant-config', () => ({
  getMerchantConfigByEntityId: jest.fn(async () => null),
}))
jest.mock('@/features/store/lib/referral-commission', () => ({
  resolveReferralCommissionPercent: () => ({ percent: 0 }),
}))
jest.mock('next-intl/server', () => ({
  getTranslations: jest.fn(async () => (key: string) => key),
  setRequestLocale: jest.fn(),
}))
jest.mock('@/lib/seo-metadata', () => ({
  buildLocalizedMetadata: jest.fn((value: unknown) => value),
}))
jest.mock('@/components/wrappers/vendor-products-wrapper', () => ({
  __esModule: true,
  default: ({ children }: { children: unknown }) => children,
}))
jest.mock('@/app/[locale]/(protected)/vendor/products/vendor-products-list', () => ({
  __esModule: true,
  default: () => null,
}))
jest.mock('@/components/wrappers/product-form-wrapper', () => ({
  __esModule: true,
  default: ({ children }: { children: unknown }) => children,
}))
jest.mock('@/app/[locale]/(protected)/vendor/products/product-form', () => ({
  __esModule: true,
  default: () => null,
}))
jest.mock('@/components/wrappers/store-wrapper', () => ({
  __esModule: true,
  default: ({ children }: { children: unknown }) => children,
}))
jest.mock('@/app/[locale]/store/settings/store-settings-client', () => ({
  __esModule: true,
  default: () => null,
}))
jest.mock('@/lib/i18n-server-redirect', () => ({
  localizedRedirect: (...args: unknown[]) => localizedRedirect(...args),
}))
jest.mock('next/navigation', () => {
  const actual = jest.requireActual('next/navigation')
  const server = jest.requireActual('next/dist/client/components/unstable-rethrow.server')
  return { ...actual, unstable_rethrow: server.unstable_rethrow }
})

import { redirect } from 'next/navigation'
import VendorProductsPage from '@/app/[locale]/(protected)/vendor/products/page'
import AddProductPage from '@/app/[locale]/(protected)/vendor/products/add/page'
import EditProductPage from '@/app/[locale]/(protected)/vendor/products/[id]/edit/page'
import StoreSettingsPage from '@/app/[locale]/store/settings/page'

function textOf(node: unknown): string {
  if (node == null || typeof node === 'boolean') return ''
  if (typeof node === 'string' || typeof node === 'number') return String(node)
  if (Array.isArray(node)) return node.map(textOf).join(' ')
  if (typeof node === 'object' && node !== null && 'props' in node) {
    return textOf((node as { props?: { children?: unknown } }).props?.children)
  }
  return ''
}

beforeEach(() => {
  authMock.mockReset()
  getVendorEntity.mockReset()
  getProductsByVendor.mockReset()
  readDoc.mockReset()
  userDocumentExists.mockReset()
  localizedRedirect.mockReset()
  userDocumentExists.mockResolvedValue(true)
  getProductsByVendor.mockResolvedValue([])
  localizedRedirect.mockImplementation(() => {
    redirect('/login')
  })
})

describe('vendor product and store settings redirects', () => {
  it('lets a login redirect leave the products catch', async () => {
    authMock.mockResolvedValue(null)
    await expect(
      VendorProductsPage({ params: Promise.resolve({ locale: 'en' }) }),
    ).rejects.toMatchObject({ digest: expect.stringContaining('NEXT_REDIRECT') })
    expect(localizedRedirect).toHaveBeenCalledWith({ locale: 'en', href: '/login' })
  })

  it('lets a no-store redirect leave the products catch', async () => {
    authMock.mockResolvedValue({ user: { id: 'user-1' } })
    getVendorEntity.mockResolvedValue(null)
    await expect(
      VendorProductsPage({ params: Promise.resolve({ locale: 'en' }) }),
    ).rejects.toMatchObject({ digest: expect.stringContaining('NEXT_REDIRECT') })
    expect(localizedRedirect).toHaveBeenCalledWith({ locale: 'en', href: '/vendor/start' })
  })

  it('still renders the products card for a normal error', async () => {
    authMock.mockResolvedValue({ user: { id: 'user-1' } })
    getVendorEntity.mockRejectedValue(new Error('database unavailable'))
    const result = await VendorProductsPage({ params: Promise.resolve({ locale: 'en' }) })
    expect(textOf(result)).toContain('Vendor Products Error')
  })

  it('continues when the inner migration catch swallows its error', async () => {
    authMock.mockResolvedValue({ user: { id: 'user-1' } })
    userDocumentExists.mockRejectedValue(new Error('migration down'))
    getVendorEntity.mockResolvedValue({ id: 'vendor-1' })
    const result = await VendorProductsPage({ params: Promise.resolve({ locale: 'en' }) })
    expect(textOf(result)).not.toContain('Vendor Products Error')
    expect(localizedRedirect).not.toHaveBeenCalled()
  })

  it('lets the add-product no-store redirect leave the catch', async () => {
    authMock.mockResolvedValue({ user: { id: 'user-1' } })
    getVendorEntity.mockResolvedValue(null)
    await expect(
      AddProductPage({ params: Promise.resolve({ locale: 'en' }) }),
    ).rejects.toMatchObject({ digest: expect.stringContaining('NEXT_REDIRECT') })
    expect(localizedRedirect).toHaveBeenCalledWith({ locale: 'en', href: '/vendor/start' })
  })

  it('lets notFound leave the edit catch', async () => {
    authMock.mockResolvedValue({ user: { id: 'user-1' } })
    getVendorEntity.mockResolvedValue({ id: 'vendor-1' })
    readDoc.mockResolvedValue({ success: false, data: null })
    await expect(
      EditProductPage({ params: Promise.resolve({ locale: 'en', id: 'missing' }) }),
    ).rejects.toMatchObject({ digest: expect.stringContaining('NEXT_HTTP_ERROR_FALLBACK') })
  })

  it('lets the wrong-owner redirect leave the edit catch', async () => {
    authMock.mockResolvedValue({ user: { id: 'user-1' } })
    getVendorEntity.mockResolvedValue({ id: 'vendor-1' })
    readDoc.mockResolvedValue({ success: true, data: { entity_id: 'other' } })
    await expect(
      EditProductPage({ params: Promise.resolve({ locale: 'en', id: 'prod-1' }) }),
    ).rejects.toMatchObject({ digest: expect.stringContaining('NEXT_REDIRECT') })
    expect(localizedRedirect).toHaveBeenCalledWith({ locale: 'en', href: '/vendor/products' })
  })

  it('still renders the edit card for a normal error', async () => {
    authMock.mockResolvedValue({ user: { id: 'user-1' } })
    getVendorEntity.mockRejectedValue(new Error('database unavailable'))
    const result = await EditProductPage({
      params: Promise.resolve({ locale: 'en', id: 'prod-1' }),
    })
    expect(textOf(result)).toContain('Edit Product Error')
  })

  it('lets the store settings login redirect leave the catch', async () => {
    authMock.mockResolvedValue(null)
    await expect(
      StoreSettingsPage({
        params: Promise.resolve({ locale: 'en' }),
        searchParams: Promise.resolve({}),
      }),
    ).rejects.toMatchObject({ digest: expect.stringContaining('NEXT_REDIRECT') })
    expect(localizedRedirect).toHaveBeenCalledWith({ locale: 'en', href: '/login' })
  })

  it('still renders the store settings card for a normal error', async () => {
    authMock.mockRejectedValue(new Error('database unavailable'))
    const result = await StoreSettingsPage({
      params: Promise.resolve({ locale: 'en' }),
      searchParams: Promise.resolve({}),
    })
    expect(textOf(result)).toContain('Store Settings Error')
  })
})
