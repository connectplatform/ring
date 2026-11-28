import { describe, expect, it } from '@jest/globals'
import {
  isTgMiniAppHref,
  isTgMiniAppRootPath,
  isTgMiniAppTabPath,
  resolveTgMiniAppParent,
  stripLocalePrefix,
  tgMiniAppPath,
} from '@/features/telegram-mini-app/lib/telegram-mini-app-paths'
import { resolveTelegramMiniAppConfig } from '@/features/telegram-mini-app/lib/telegram-mini-app-config'

describe('telegram-mini-app paths', () => {
  it('strips supported locale prefixes only', () => {
    expect(stripLocalePrefix('/uk/tg-mini-app/store')).toBe('/tg-mini-app/store')
    expect(stripLocalePrefix('/de/tg-mini-app')).toBe('/tg-mini-app')
    expect(stripLocalePrefix('/tg-mini-app')).toBe('/tg-mini-app')
    expect(stripLocalePrefix('/fr/tg-mini-app')).toBe('/fr/tg-mini-app')
  })

  it('detects root and tab paths', () => {
    expect(isTgMiniAppRootPath('/ru/tg-mini-app/')).toBe(true)
    expect(isTgMiniAppRootPath('/ru/tg-mini-app/store')).toBe(false)
    expect(isTgMiniAppTabPath('/uk/tg-mini-app', '/tg-mini-app')).toBe(true)
    expect(isTgMiniAppTabPath('/uk/tg-mini-app/store', '/tg-mini-app')).toBe(false)
    expect(isTgMiniAppTabPath('/uk/tg-mini-app/store/abc', '/tg-mini-app/store')).toBe(true)
    expect(isTgMiniAppTabPath('/uk/tg-mini-app/storefront', '/tg-mini-app/store')).toBe(false)
  })

  it('joins and validates Mini App hrefs', () => {
    expect(tgMiniAppPath()).toBe('/tg-mini-app')
    expect(tgMiniAppPath('/store/cart/')).toBe('/tg-mini-app/store/cart')
    expect(isTgMiniAppHref('/tg-mini-app/orders?x=1')).toBe(true)
    expect(isTgMiniAppHref('/store')).toBe(false)
  })

  it('resolves the BackButton parent', () => {
    expect(resolveTgMiniAppParent('/uk/tg-mini-app')).toBeNull()
    expect(resolveTgMiniAppParent('/uk/tg-mini-app/store')).toBe('/tg-mini-app')
    expect(resolveTgMiniAppParent('/uk/tg-mini-app/store/abc')).toBe('/tg-mini-app/store')
    expect(
      resolveTgMiniAppParent('/en/tg-mini-app/store/checkout/processing', {
        '/tg-mini-app/store/checkout': '/tg-mini-app/store/cart',
      }),
    ).toBe('/tg-mini-app/store/cart')
    expect(
      resolveTgMiniAppParent('/en/tg-mini-app/vendor', { '/tg-mini-app/vendor': '/tg-mini-app/account' }),
    ).toBe('/tg-mini-app/account')
    expect(resolveTgMiniAppParent('/en/store/abc')).toBeNull()
  })
})

describe('resolveTelegramMiniAppConfig', () => {
  it('defaults everything off without config', () => {
    const cfg = resolveTelegramMiniAppConfig(undefined)
    expect(cfg.enabled).toBe(false)
    expect(cfg.publicBotEnabled).toBe(false)
    expect(cfg.tabs).toEqual([])
    expect(cfg.useTelegramTheme).toBe(true)
    expect(cfg.backButtonHref).toBeNull()
  })

  it('keeps valid tabs inside /tg-mini-app and normalizes the bot username', () => {
    const cfg = resolveTelegramMiniAppConfig({
      enabled: true,
      botUsername: '@demo_bot',
      appShortName: 'shop',
      publicBot: { enabled: true },
      tabs: [
        { id: 'market', href: '/tg-mini-app', icon: 'store' },
        { id: 'cart', href: '/tg-mini-app/store/cart', icon: 'shopping-cart', badge: 'cart' },
        { id: 'escape', href: '/admin' },
      ],
      backButtonHref: '/tg-mini-app',
    })
    expect(cfg.botUsername).toBe('demo_bot')
    expect(cfg.appShortName).toBe('shop')
    expect(cfg.tabs.map((t) => t.id)).toEqual(['market', 'cart'])
    expect(cfg.publicBotEnabled).toBe(true)
    expect(cfg.backButtonHref).toBe('/tg-mini-app')
  })
})
