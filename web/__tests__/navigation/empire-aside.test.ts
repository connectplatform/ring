jest.mock('@/lib/ring-config-core', () => ({
  getPresetPack: () => null,
  getSystemConfigSnapshot: () => ({}),
  readFeatureFlagPath: () => undefined,
  isSupportEnabled: () => false,
}))

import { ROUTES } from '@/constants/routes'
import { resolveEmpireAsideGroups, type ResolveEmpireAsideOptions } from '@/lib/navigation/empire-aside'

const tNav = (key: string) => `t:${key}`

function resolve(overrides: Partial<ResolveEmpireAsideOptions> = {}) {
  return resolveEmpireAsideGroups({
    locale: 'en',
    tNav,
    pathname: '/en',
    nativeSymbol: 'RING',
    confidential: false,
    packId: null,
    config: {},
    calculatorEnabled: true,
    supportUpsell: null,
    ...overrides,
  })
}

const shape = (groups: ReturnType<typeof resolve>) =>
  groups.map((group) => ({ id: group.id, items: group.items.map((item) => item.id) }))

describe('resolveEmpireAsideGroups', () => {
  it('keeps the Layer1 default groups when navigation.aside is absent', () => {
    expect(shape(resolve())).toEqual([
      { id: 'concepts', items: ['economics', 'appPublisher', 'globalImpact', 'aiWeb3'] },
      { id: 'docs', items: ['quickStart', 'calculator', 'roadmap'] },
    ])
    const [concepts, docs] = resolve()
    expect(concepts.items[0]).toMatchObject({ href: ROUTES.TOKEN_ECONOMY('en'), label: 'RING t:sidebar.economics', icon: 'coins' })
    expect(docs.label).toBe('t:sidebar.getStarted')
  })

  it('hides both default groups for packs', () => {
    expect(resolve({ packId: 'mvm-agricultural' })).toEqual([])
  })

  it('hides concepts for confidential roles', () => {
    expect(shape(resolve({ confidential: true })).map((group) => group.id)).toEqual(['docs'])
  })

  it('swaps calculator for support and hosting upsell', () => {
    const groups = resolve({
      calculatorEnabled: false,
      supportEnabled: true,
      supportUpsell: { href: 'https://ringdom.org/calculator', labelKey: 'sidebar.hostingUpsell' },
    })
    expect(shape(groups)[1]).toEqual({ id: 'docs', items: ['quickStart', 'support', 'hostingUpsell', 'roadmap'] })
    expect(groups[1].items[2].href).toBe('https://ringdom.org/calculator')
  })

  it('applies exclude, drops empty groups, and appends the extra group', () => {
    const groups = resolve({
      pathname: '/uk/maps',
      locale: 'uk',
      config: {
        exclude: ['economics', 'appPublisher', 'globalImpact', 'aiWeb3', 'quickStart', 'calculator', 'roadmap'],
        extraLabelKey: 'sidebar.ringdom',
        extra: [
          { id: 'calculator', labelKey: 'sidebar.calculatorCta', href: '/calculator', icon: 'calculator' },
          { id: 'maps', labelKey: 'sidebar.maps', href: '/maps', icon: 'map' },
        ],
      },
    })
    expect(shape(groups)).toEqual([{ id: 'extra', items: ['calculator', 'maps'] }])
    expect(groups[0].label).toBe('t:sidebar.ringdom')
    expect(groups[0].items[1]).toMatchObject({ href: '/uk/maps', label: 't:sidebar.maps', active: true })
    expect(groups[0].items[0].active).toBe(false)
  })

  it('passes absolute extra hrefs through', () => {
    const groups = resolve({
      config: { extra: [{ id: 'ext', labelKey: 'x', href: 'https://example.org/a', icon: 'map' }] },
    })
    expect(groups[groups.length - 1].items[0].href).toBe('https://example.org/a')
    expect(groups[groups.length - 1].label).toBe('')
  })

  it('appends support after roadmap when include lists it and calculator stays on', () => {
    const groups = resolve({ config: { include: ['support'] }, supportEnabled: true })
    expect(shape(groups)[1]).toEqual({
      id: 'docs',
      items: ['quickStart', 'calculator', 'roadmap', 'support'],
    })
    expect(groups[1].items[3]).toMatchObject({
      href: ROUTES.SUPPORT('en'),
      label: 't:sidebar.support',
      icon: 'heart-handshake',
    })
  })

  it('does not duplicate support when calculator is already swapped', () => {
    const groups = resolve({
      calculatorEnabled: false,
      supportEnabled: true,
      config: { include: ['support'] },
    })
    expect(shape(groups)[1]).toEqual({ id: 'docs', items: ['quickStart', 'support', 'roadmap'] })
  })

  it('respects exclude over include for support', () => {
    const groups = resolve({
      supportEnabled: true,
      config: { include: ['support'], exclude: ['support'] },
    })
    expect(shape(groups)[1]).toEqual({ id: 'docs', items: ['quickStart', 'calculator', 'roadmap'] })
  })

  it('ignores include support when support.enabled is off', () => {
    const groups = resolve({ config: { include: ['support'] }, supportEnabled: false })
    expect(shape(groups)[1]).toEqual({ id: 'docs', items: ['quickStart', 'calculator', 'roadmap'] })
  })

  it('does not swap calculator for support when support.enabled is off', () => {
    const groups = resolve({
      calculatorEnabled: false,
      supportEnabled: false,
      supportUpsell: { href: 'https://ringdom.org/calculator', labelKey: 'sidebar.hostingUpsell' },
    })
    expect(shape(groups)[1]).toEqual({ id: 'docs', items: ['quickStart', 'roadmap'] })
  })
})
