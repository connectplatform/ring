import {
  WEB_STORE_SURFACE,
  buildCheckoutReturnUrl,
  buildStoreHrefs,
  isSafeReturnPath,
  storeSurfacePaths,
} from '@/features/store/lib/store-surface'
import { TG_MINI_APP_STORE_SURFACE } from '@/features/telegram-mini-app/lib/telegram-mini-app-store-surface'
import { ROUTES, withLocale } from '@/constants/routes'
import { defaultLocale } from '@/i18n/shared'

const other = defaultLocale === 'en' ? 'uk' : 'en'

describe('store surface paths', () => {
  it('web surface matches the historic /store routes', () => {
    const p = storeSurfacePaths()
    expect(p.store).toBe('/store')
    expect(p.product('p1')).toBe('/store/p1')
    expect(p.cart).toBe('/store/cart')
    expect(p.checkout).toBe('/store/checkout')
    expect(p.checkoutProcessing).toBe('/store/checkout/processing')
    expect(p.checkoutStatus('success')).toBe('/store/checkout/success')
    expect(p.orders).toBe('/store/orders')
    expect(p.order('o1')).toBe('/store/orders/o1')
    expect(p.vendor('v1')).toBe('/store/vendors/v1')
    expect(p.category('fresh veg')).toBe('/store?category=fresh%20veg')
  })

  it('Mini App surface keeps every link under /tg-mini-app', () => {
    const p = storeSurfacePaths(TG_MINI_APP_STORE_SURFACE)
    const all = [p.store, p.product('x'), p.cart, p.checkout, p.checkoutProcessing, p.orders, p.order('o'), p.vendor('v')]
    for (const href of all) expect(href.startsWith('/tg-mini-app/')).toBe(true)
    expect(p.order('o1')).toBe('/tg-mini-app/orders/o1')
  })

  it('trims trailing slashes on custom bases', () => {
    const p = storeSurfacePaths({ id: 'x', basePath: '/shop/', ordersPath: '/shop/orders/' })
    expect(p.cart).toBe('/shop/cart')
    expect(p.order('1')).toBe('/shop/orders/1')
  })
})

describe('buildStoreHrefs', () => {
  it('localizes like withLocale and keeps queries', () => {
    const h = buildStoreHrefs(other as never)
    expect(h.store).toBe(withLocale(other as never, '/store'))
    expect(h.category('veg')).toBe(`${withLocale(other as never, '/store')}?category=veg`)
    expect(buildStoreHrefs(defaultLocale as never).cart).toBe('/store/cart')
  })

  it('web hrefs equal ROUTES for the store pages', () => {
    const h = buildStoreHrefs(other as never, WEB_STORE_SURFACE)
    if (typeof (ROUTES as Record<string, unknown>).STORE === 'function') {
      expect(h.store).toBe((ROUTES as unknown as { STORE: (l: string) => string }).STORE(other))
    }
  })
})

describe('return path safety', () => {
  it.each([
    ['/uk/tg-mini-app/store/checkout/processing', true],
    ['/store?x=1', true],
    ['//evil.example/x', false],
    ['/\\evil', false],
    ['https://evil.example', false],
    ['/javascript:alert(1)', false],
    ['/ok\nnope', false],
    ['', false],
    [null, false],
  ])('%p -> %p', (input, ok) => {
    expect(isSafeReturnPath(input as string | null)).toBe(ok)
  })

  it('builds the checkout return url from a safe path or the surface default', () => {
    expect(buildCheckoutReturnUrl('https://s.example', 'uk' as never, TG_MINI_APP_STORE_SURFACE)).toBe(
      'https://s.example/uk/tg-mini-app/store/checkout/processing?orderId=PENDING',
    )
    expect(buildCheckoutReturnUrl('https://s.example', 'en' as never, WEB_STORE_SURFACE, '/en/store/checkout/processing?a=1')).toBe(
      'https://s.example/en/store/checkout/processing?a=1&orderId=PENDING',
    )
    expect(buildCheckoutReturnUrl('https://s.example', 'en' as never, WEB_STORE_SURFACE, '//evil')).toBe(
      'https://s.example/en/store/checkout/processing?orderId=PENDING',
    )
  })
})
