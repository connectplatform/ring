import { getResolvedPlatformMenuItems } from '@/lib/navigation/platform-menu'
import type { Locale } from '@/i18n/shared'

const locale = 'en' as Locale

describe('getResolvedPlatformMenuItems orders', () => {
  it('hides orders unless the visitor is signed in', () => {
    const ids = getResolvedPlatformMenuItems(locale).map((item) => item.id)
    expect(ids).not.toContain('orders')
    const signedIn = getResolvedPlatformMenuItems(locale, { signedIn: true }).map((item) => item.id)
    expect(signedIn).toContain('orders')
    expect(signedIn).toEqual(['news', 'features', 'docs', 'opportunities', 'orders'])
  })

  it('points community Features at /intro', () => {
    const features = getResolvedPlatformMenuItems(locale, { signedIn: true }).find(
      (item) => item.id === 'features',
    )
    expect(features?.href).toBe('/intro')
  })
})
