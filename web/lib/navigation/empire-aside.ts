/**
 * Desktop aside groups below the primary rail (generic L1 chrome mechanism).
 *
 * `resolveEmpireAsideGroups()` returns the aside groups as data. Both
 * `sidebar-aside.tsx` and `sidebar-synced-layout.tsx` render from it, so the
 * two surfaces cannot drift.
 *
 * Default groups are ring-platform.org content kept as the L1 default:
 *   concepts: economics, appPublisher, globalImpact, aiWeb3
 *   docs:     quickStart, calculator (or support + hostingUpsell), roadmap
 *
 * Rules, in order:
 *   1. `presets.pack` set (GreenFood, Vikka, n9life, evolvement): both default
 *      groups are hidden. Packs must not fork sidebar chrome; they only
 *      overwrite primary-nav.ts.
 *   2. Confidential roles never see the concepts group.
 *   3. `calculator.enabled: false` swaps calculator for support + optional
 *      `support.upsell` link, only when `support.enabled` is true.
 *   4. ring-config `navigation.aside.include` adds listed default ids that the
 *      calculator swap would hide. `support` is appended after roadmap (same
 *      Get Started group). No-op if the id is already present or excluded,
 *      or if `support.enabled` is not true. Default: none.
 *   5. ring-config `navigation.aside.exclude` hides default item ids.
 *   6. ring-config `navigation.aside.extra` is appended as its own group,
 *      titled by `navigation.aside.extraLabelKey`.
 * Groups left with zero items are dropped, so no orphan divider renders.
 *
 * Clones shape the aside through `navigation.aside` in ring-config.json and
 * keep their labels in their own `navigation.*` locale overlay. Chrome stays L1.
 * With no `navigation.aside` key the output matches the L1 default exactly.
 */
import { getPresetPack, getSystemConfigSnapshot, isSupportEnabled } from '@/lib/ring-config-core'
import { ROUTES, withLocale } from '@/constants/routes'
import { sidebarPathIsActive } from '@/lib/navigation/desktop-primary-nav'
import type { AsideNavConfig } from '@/lib/ring-config-types'
import type { Locale } from '@/i18n/shared'

export function hideEmpireAsideGroups(packId?: string | null): boolean {
  const pack = packId === undefined ? getPresetPack() : packId
  return Boolean(pack && pack.trim())
}

/**
 * Calculator is a paid Empire feature (ringdom.org). Visible unless the active
 * clone config explicitly sets top-level `calculator.enabled: false`.
 */
export function isCalculatorAsideEnabled(): boolean {
  return getSystemConfigSnapshot().calculator?.enabled !== false
}

export type SupportAsideUpsell = { href: string; labelKey: string } | null

/**
 * Upsell link shown next to the Support aside item (ring-platform.org to
 * ringdom.org hosting). Returns null when config `support.upsell.href` is unset.
 * Absolute http(s) hrefs pass through; root paths get the active locale prefix.
 */
export function getSupportAsideUpsell(locale: Locale): SupportAsideUpsell {
  const upsell = getSystemConfigSnapshot().support?.upsell
  if (!upsell?.href) return null
  return {
    href: localizeAsideHref(locale, upsell.href),
    labelKey: upsell.labelKey ?? 'sidebar.hostingUpsell',
  }
}

export function getAsideNavConfig(): AsideNavConfig {
  return getSystemConfigSnapshot().navigation?.aside ?? {}
}

/** Stable ids of the L1 default aside items (targets for `navigation.aside.exclude`). */
export const EMPIRE_ASIDE_ITEM_IDS = [
  'economics',
  'appPublisher',
  'globalImpact',
  'aiWeb3',
  'quickStart',
  'calculator',
  'support',
  'hostingUpsell',
  'roadmap',
] as const

export type EmpireAsideItemId = (typeof EMPIRE_ASIDE_ITEM_IDS)[number]

export type EmpireAsideGroupId = 'concepts' | 'docs' | 'extra'

export type EmpireAsideItem = {
  id: string
  href: string
  label: string
  /** Id from `lib/navigation/primary-nav-icons.ts` */
  icon: string
  active: boolean
}

export type EmpireAsideGroup = {
  id: EmpireAsideGroupId
  /** Resolved section header text (may be empty when no label key is set). */
  label: string
  items: EmpireAsideItem[]
}

export type AsideTranslator = (key: string, values?: Record<string, string>) => string

export type ResolveEmpireAsideOptions = {
  locale: Locale
  tNav: AsideTranslator
  pathname: string
  /** Native token symbol prefix for the economics label (e.g. RING). */
  nativeSymbol: string
  /** True for roles with confidential access: hides the concepts group. */
  confidential: boolean
  /** Test seams. Default to the active clone config. */
  packId?: string | null
  config?: AsideNavConfig
  calculatorEnabled?: boolean
  supportEnabled?: boolean
  supportUpsell?: SupportAsideUpsell
}

function localizeAsideHref(locale: Locale, href: string): string {
  if (/^https?:\/\//i.test(href)) return href
  const path = href.startsWith('/') ? href : `/${href}`
  return withLocale(locale, path)
}

export function resolveEmpireAsideGroups(options: ResolveEmpireAsideOptions): EmpireAsideGroup[] {
  const { locale, tNav, pathname, nativeSymbol, confidential } = options
  const hidePackGroups = hideEmpireAsideGroups(options.packId)
  const config = options.config ?? getAsideNavConfig()
  const calculatorEnabled = options.calculatorEnabled ?? isCalculatorAsideEnabled()
  const supportEnabled = options.supportEnabled ?? isSupportEnabled()
  const supportUpsell =
    options.supportUpsell === undefined ? getSupportAsideUpsell(locale) : options.supportUpsell
  const exclude = new Set(config.exclude ?? [])

  const item = (id: string, href: string, label: string, icon: string): EmpireAsideItem => ({
    id,
    href,
    label,
    icon,
    active: sidebarPathIsActive(pathname, href, locale),
  })

  const groups: EmpireAsideGroup[] = []

  if (!hidePackGroups && !confidential) {
    groups.push({
      id: 'concepts',
      label: tNav('sidebar.concepts', { default: 'Platform Concepts' }),
      items: [
        item('economics', ROUTES.TOKEN_ECONOMY(locale), `${nativeSymbol} ${tNav('sidebar.economics')}`, 'coins'),
        item('appPublisher', ROUTES.ABOUT_PUBLISHER(locale), tNav('sidebar.appPublisher'), 'heart'),
        item('globalImpact', ROUTES.GLOBAL_IMPACT(locale), tNav('sidebar.globalImpact'), 'globe'),
        item('aiWeb3', ROUTES.AI_WEB3(locale), tNav('sidebar.aiMeetsWeb3'), 'zap'),
      ],
    })
  }

  if (!hidePackGroups) {
    const docs: EmpireAsideItem[] = [
      item('quickStart', ROUTES.DOCS_GETTING_STARTED(locale), tNav('sidebar.quickStart'), 'rocket'),
    ]
    if (calculatorEnabled) {
      docs.push(item('calculator', ROUTES.CALCULATOR(locale), tNav('sidebar.calculatorCta'), 'calculator'))
    } else if (supportEnabled) {
      docs.push(
        item('support', ROUTES.SUPPORT(locale), tNav('sidebar.support', { default: 'Support' }), 'heart-handshake'),
      )
      if (supportUpsell) {
        docs.push(
          item(
            'hostingUpsell',
            supportUpsell.href,
            tNav(supportUpsell.labelKey, { default: 'Host on Ringdom' }),
            'external-link',
          ),
        )
      }
    }
    docs.push(item('roadmap', ROUTES.ROADMAP(locale), tNav('sidebar.roadmap'), 'map'))
    const include = new Set(config.include ?? [])
    if (
      supportEnabled &&
      include.has('support') &&
      !docs.some((entry) => entry.id === 'support')
    ) {
      docs.push(
        item('support', ROUTES.SUPPORT(locale), tNav('sidebar.support', { default: 'Support' }), 'heart-handshake'),
      )
    }
    groups.push({ id: 'docs', label: tNav('sidebar.getStarted'), items: docs })
  }

  for (const group of groups) {
    group.items = group.items.filter((entry) => !exclude.has(entry.id))
  }

  const extra = config.extra ?? []
  if (extra.length > 0) {
    groups.push({
      id: 'extra',
      label: config.extraLabelKey ? tNav(config.extraLabelKey) : '',
      items: extra.map((entry) =>
        item(entry.id, localizeAsideHref(locale, entry.href), tNav(entry.labelKey), entry.icon),
      ),
    })
  }

  return groups.filter((group) => group.items.length > 0)
}
