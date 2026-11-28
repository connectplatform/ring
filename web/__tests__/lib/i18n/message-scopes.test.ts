jest.mock('server-only', () => ({}))
jest.mock('@/lib/seo-metadata', () => ({
  pathnameWithoutLocale: (pathname: string) => {
    const match = pathname.match(/^\/(en|uk|ru)(?=\/|$)/)
    return match ? pathname.slice(match[0].length) || '/' : pathname
  },
}))

import { getLocaleFileIdsForScope, resolveMessageScope } from '@/lib/i18n/message-scopes'

describe('resolveMessageScope', () => {
  it('maps primary segments after layout unification', () => {
    expect(resolveMessageScope('/store')).toBe('public-store')
    expect(resolveMessageScope('/uk/store')).toBe('public-store')
    expect(resolveMessageScope('/opportunities')).toBe('authenticated')
    expect(resolveMessageScope('/en/opportunities')).toBe('authenticated')
    expect(resolveMessageScope('/admin')).toBe('admin')
    expect(resolveMessageScope('/confidential/entities')).toBe('confidential')
    expect(resolveMessageScope('/docs/roadmap')).toBe('confidential')
    expect(resolveMessageScope('/store/settings')).toBe('authenticated')
    expect(resolveMessageScope('/membership/success')).toBe('authenticated')
    expect(resolveMessageScope('/membership')).toBe('public')
    // /[username] profile pages fall through to 'public'
    expect(resolveMessageScope('/ray')).toBe('public')
    expect(resolveMessageScope('/en/ray')).toBe('public')
    expect(resolveMessageScope('/ray/my-article')).toBe('public')
  })

  it('routes the Telegram Mini App to its own scope with store, account and vendor copy', () => {
    expect(resolveMessageScope('/tg-mini-app')).toBe('telegram-mini-app')
    expect(resolveMessageScope('/uk/tg-mini-app/store/p1')).toBe('telegram-mini-app')
    expect(resolveMessageScope('/en/tg-mini-app/orders/o1')).toBe('telegram-mini-app')
    expect(resolveMessageScope('/tg-mini-appx')).not.toBe('telegram-mini-app')
    const ids = getLocaleFileIdsForScope('telegram-mini-app')
    expect(ids).toEqual(expect.arrayContaining(['telegramMiniApp', 'vendor', 'common']))
    expect(new Set(ids).size).toBe(ids.length)
    expect(getLocaleFileIdsForScope('full')).toContain('telegramMiniApp')
  })
})
