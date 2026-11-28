import { describe, expect, it } from '@jest/globals'
import {
  buildMiniAppDeepLink,
  buildStartParam,
  decodeStartParamId,
  encodeStartParamId,
  parseStartParam,
  readStartParamFromLocation,
} from '@/features/telegram-mini-app/lib/start-param'

describe('parseStartParam (startapp grammar)', () => {
  it('maps every documented payload to its Mini App route', () => {
    expect(parseStartParam('').href).toBe('/tg-mini-app')
    expect(parseStartParam(undefined).kind).toBe('home')
    expect(parseStartParam('product_abc123').href).toBe('/tg-mini-app/store/abc123')
    expect(parseStartParam('vendor_ent_42').href).toBe('/tg-mini-app/store/vendors/ent_42')
    expect(parseStartParam('cat_vegetables')).toMatchObject({
      kind: 'category',
      value: 'vegetables',
      path: '/tg-mini-app/store',
      href: '/tg-mini-app/store?category=vegetables',
    })
    expect(parseStartParam('groupbuy').href).toBe('/tg-mini-app/groupbuy')
    expect(parseStartParam('groupbuy_opp1').href).toBe('/tg-mini-app/groupbuy/opp1')
    expect(parseStartParam('orders').href).toBe('/tg-mini-app/orders')
    expect(parseStartParam('order_order_1764_x9').href).toBe('/tg-mini-app/orders/order_1764_x9')
    expect(parseStartParam('cart').href).toBe('/tg-mini-app/store/cart')
    expect(parseStartParam('vendorpanel').href).toBe('/tg-mini-app/vendor')
    expect(parseStartParam('ref_RAY2026')).toMatchObject({
      kind: 'ref',
      value: 'RAY2026',
      href: '/tg-mini-app?ref=RAY2026',
    })
  })

  it('falls back to home for unknown or malformed payloads', () => {
    for (const bad of ['unknown_1', 'product_', '_x', 'product', 'a/b', 'x'.repeat(65), 'order_a b', 'product_..%2F']) {
      const parsed = parseStartParam(bad)
      expect(parsed.kind).toBe('home')
      expect(parsed.href).toBe('/tg-mini-app')
      expect(parsed.fallback).toBe(true)
    }
  })

  it('decodes b-prefixed base64url ids only when they hide unsafe characters', () => {
    const encoded = encodeStartParamId('item/42 green')
    expect(encoded.startsWith('b')).toBe(true)
    expect(decodeStartParamId(encoded)).toBe('item/42 green')
    expect(parseStartParam(`product_${encoded}`).href).toBe('/tg-mini-app/store/item%2F42%20green')
    // Plain ids that start with b stay as-is.
    expect(decodeStartParamId('banana')).toBe('banana')
    expect(encodeStartParamId('banana')).toBe('banana')
    expect(parseStartParam('product_banana').href).toBe('/tg-mini-app/store/banana')
  })

  it('round-trips through buildStartParam', () => {
    expect(buildStartParam({ kind: 'home' })).toBe('')
    expect(buildStartParam({ kind: 'cart' })).toBe('cart')
    expect(buildStartParam({ kind: 'vendorPanel' })).toBe('vendorpanel')
    const payload = buildStartParam({ kind: 'product', value: 'p 1' })
    expect(parseStartParam(payload).value).toBe('p 1')
    expect(buildStartParam({ kind: 'category', value: 'fruit' })).toBe('cat_fruit')
    expect(() => buildStartParam({ kind: 'product', value: 'x'.repeat(80) })).toThrow()
  })

  it('builds t.me deep links', () => {
    expect(buildMiniAppDeepLink('@demo_bot', 'shop')).toBe('https://t.me/demo_bot/shop')
    expect(buildMiniAppDeepLink('demo_bot', 'shop', 'product_1')).toBe(
      'https://t.me/demo_bot/shop?startapp=product_1',
    )
  })

  it('reads the start param from initDataUnsafe, query or hash', () => {
    expect(readStartParamFromLocation('', '', 'cart')).toBe('cart')
    expect(readStartParamFromLocation('?tgWebAppStartParam=orders', '', null)).toBe('orders')
    expect(readStartParamFromLocation('', '#tgWebAppData=x&tgWebAppStartParam=groupbuy', undefined)).toBe('groupbuy')
    expect(readStartParamFromLocation('', '', '')).toBeNull()
  })
})
