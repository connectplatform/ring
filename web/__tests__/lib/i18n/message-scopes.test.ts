jest.mock('server-only', () => ({}))

import { getLocaleFileIdsForScope, resolveMessageScope } from '@/lib/i18n/message-scopes'
import { mergeMessageRecords } from '@/lib/i18n/merge-messages'
import { scopeCovers } from '@/lib/i18n/message-scope-resolver'

describe('resolveMessageScope', () => {
  it('maps primary segments after layout unification', () => {
    expect(resolveMessageScope('/store')).toBe('public-store')
    expect(resolveMessageScope('/uk/store')).toBe('public-store')
    expect(resolveMessageScope('/opportunities')).toBe('public')
    expect(resolveMessageScope('/en/opportunities')).toBe('public')
    expect(resolveMessageScope('/entities')).toBe('public')
    expect(resolveMessageScope('/opportunities/abc123')).toBe('public')
    expect(resolveMessageScope('/entities/abc123')).toBe('public')
    expect(resolveMessageScope('/opportunities/add')).toBe('authenticated')
    expect(resolveMessageScope('/entities/my')).toBe('authenticated')
    expect(resolveMessageScope('/opportunities/abc123/edit')).toBe('authenticated')
    expect(resolveMessageScope('/admin')).toBe('admin')
    expect(resolveMessageScope('/confidential/entities')).toBe('confidential')
    expect(resolveMessageScope('/docs/roadmap')).toBe('confidential')
    expect(resolveMessageScope('/store/settings')).toBe('authenticated')
    expect(resolveMessageScope('/membership/success')).toBe('authenticated')
    expect(resolveMessageScope('/membership')).toBe('public')
    expect(resolveMessageScope('/warehouses')).toBe('authenticated')
    expect(resolveMessageScope('/about')).toBe('public')
    expect(resolveMessageScope('/intro')).toBe('presentation')
    expect(resolveMessageScope('/uk/intro')).toBe('presentation')
    expect(getLocaleFileIdsForScope('presentation')).toContain('intro')
    expect(getLocaleFileIdsForScope('presentation')).toContain('about')
    expect(getLocaleFileIdsForScope('presentation')).toEqual(
      expect.arrayContaining(['modEntities', 'modOpp', 'modStore']),
    )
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

  it('keeps admin and profile copy off public home', () => {
    const home = getLocaleFileIdsForScope('public-home')
    expect(home).not.toContain('modAdmin')
    expect(home).not.toContain('modProfile')
    expect(home).not.toContain('modWallet')
    expect(home).toContain('modEntities')
    expect(home).toContain('modStore')
    expect(home).toContain('modMessenger')
    expect(getLocaleFileIdsForScope('public')).toContain('about')
    expect(getLocaleFileIdsForScope('public')).toContain('modMembership')
    expect(getLocaleFileIdsForScope('public')).not.toContain('modAdmin')
    expect(getLocaleFileIdsForScope('authenticated')).toContain('modAdmin')
    expect(getLocaleFileIdsForScope('admin')).toContain('modAdmin')
    expect(scopeCovers('admin', 'public-home')).toBe(true)
    expect(scopeCovers('public-home', 'public')).toBe(false)
    expect(scopeCovers('public', 'authenticated')).toBe(false)
  })

  it('loads navigation copy on the lean login scope', () => {
    expect(resolveMessageScope('/login')).toBe('auth')
    expect(resolveMessageScope('/en/login')).toBe('auth')
    const ids = getLocaleFileIdsForScope('auth')
    expect(ids).toEqual(expect.arrayContaining(['common', 'pages', 'modAuth', 'config', 'navigation']))
    expect(ids).not.toContain('modAdmin')
    expect(ids).not.toContain('modStore')
  })
})

describe('mergeMessageRecords', () => {
  it('deep-merges nested namespaces without dropping existing keys', () => {
    const merged = mergeMessageRecords(
      { modules: { store: { title: 'Store' } }, common: { ok: 'OK' } },
      { modules: { admin: { dashboard: 'Dashboard' } } },
    )
    expect(merged).toEqual({
      modules: { store: { title: 'Store' }, admin: { dashboard: 'Dashboard' } },
      common: { ok: 'OK' },
    })
  })
})
