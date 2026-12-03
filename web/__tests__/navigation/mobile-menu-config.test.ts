import { ROUTES } from '@/constants/routes'
import { applyMobileMenuConfig } from '@/lib/navigation/mobile-menu-config'
import type { PrimaryNavMobileItem } from '@/lib/navigation/primary-nav'

const entities: PrimaryNavMobileItem = {
  id: 'entities',
  kind: 'href',
  href: (locale) => ROUTES.ENTITIES(locale),
  labelKeys: ['entities'],
  icon: 'users',
  activeMatch: 'pathname',
}

const opportunities: PrimaryNavMobileItem = {
  id: 'opportunities',
  kind: 'href',
  href: (locale) => ROUTES.OPPORTUNITIES(locale),
  labelKeys: ['opportunities'],
  icon: 'briefcase',
  activeMatch: 'pathname',
}

const overflow: PrimaryNavMobileItem = {
  id: 'overflow',
  kind: 'overflow-menu',
  labelKeys: ['menu.title'],
  icon: 'more-horizontal',
}

const items: PrimaryNavMobileItem[] = [opportunities, entities, overflow]

describe('applyMobileMenuConfig', () => {
  it('returns the original slots when config is empty', () => {
    expect(applyMobileMenuConfig(items, {})).toEqual(items)
    expect(applyMobileMenuConfig(items, { replaceById: {} })).toEqual(items)
    expect(applyMobileMenuConfig(items, null)).toEqual(items)
  })

  it('replaces a mobile slot in place without touching its neighbours', () => {
    const result = applyMobileMenuConfig(items, {
      replaceById: {
        entities: {
          id: 'support',
          href: '/support',
          labelKey: 'sidebar.support',
          icon: 'heart-handshake',
        },
      },
    }, { supportEnabled: true })
    expect(result).toHaveLength(3)
    expect(result[0]).toBe(opportunities)
    expect(result[2]).toBe(overflow)
    expect(result[1]).toMatchObject({
      id: 'support',
      kind: 'href',
      labelKeys: ['sidebar.support'],
      icon: 'heart-handshake',
      activeMatch: 'pathname',
    })
    if (result[1].kind !== 'href') throw new Error('expected href item')
    expect(result[1].href('uk')).toBe(ROUTES.SUPPORT('uk'))
  })

  it('leaves the original slot when support.enabled is off', () => {
    const result = applyMobileMenuConfig(items, {
      replaceById: {
        entities: {
          id: 'support',
          href: '/support',
          labelKey: 'sidebar.support',
          icon: 'heart-handshake',
        },
      },
    }, { supportEnabled: false })
    expect(result).toEqual(items)
  })

  it('ignores unknown source ids and incomplete replacements', () => {
    const result = applyMobileMenuConfig(items, {
      replaceById: {
        missing: { id: 'support', href: '/support', labelKey: 'sidebar.support', icon: 'heart' },
        entities: { id: 'support', href: '/support', labelKey: '', icon: 'heart-handshake' },
      },
    })
    expect(result).toEqual(items)
  })
})
