/**
 * Clone shaping of the mobile bottom bar. Packs overwrite primary-nav.ts, so
 * this helper lives in a file they do not touch and is applied by L1 chrome
 * (bottom-navigation.tsx) after the pack/L1 manifest is built.
 *
 * `navigation.mobileMenu.replaceById` swaps a slot in place (same position).
 * Desktop primary rail is unchanged. Omit the key to keep Layer1 / pack slots.
 */
import { withLocale } from '@/constants/routes'
import { getSystemConfigSnapshot, isSupportEnabled } from '@/lib/ring-config-core'
import type { PrimaryNavMobileItem } from '@/lib/navigation/primary-nav'
import type { MobileMenuConfig, PlatformMenuExtraItem } from '@/lib/ring-config-types'
import type { Locale } from '@/i18n/shared'

export function getMobileMenuConfig(): MobileMenuConfig {
  return getSystemConfigSnapshot().navigation?.mobileMenu ?? {}
}

function localizeHref(locale: Locale, href: string): string {
  if (/^https?:\/\//i.test(href)) return href
  const path = href.startsWith('/') ? href : `/${href}`
  return withLocale(locale, path)
}

function toMobileItem(entry: PlatformMenuExtraItem): PrimaryNavMobileItem {
  return {
    id: entry.id,
    kind: 'href',
    href: (locale) => localizeHref(locale, entry.href),
    labelKeys: [entry.labelKey],
    icon: entry.icon,
    activeMatch: 'pathname',
  }
}

function isSupportReplacement(entry: PlatformMenuExtraItem): boolean {
  if (entry.id === 'support') return true
  const href = entry.href.trim().replace(/\/$/, '')
  return href === '/support' || href.endsWith('/support')
}

export function applyMobileMenuConfig(
  items: readonly PrimaryNavMobileItem[],
  config?: MobileMenuConfig | null,
  options?: { supportEnabled?: boolean },
): PrimaryNavMobileItem[] {
  const replaceById = config?.replaceById
  if (!replaceById || Object.keys(replaceById).length === 0) return [...items]
  const supportEnabled = options?.supportEnabled ?? isSupportEnabled()
  return items.map((item) => {
    const replacement = replaceById[item.id]
    if (!replacement?.id || !replacement.href || !replacement.labelKey || !replacement.icon) {
      return item
    }
    if (!supportEnabled && isSupportReplacement(replacement)) {
      return item
    }
    return toMobileItem(replacement)
  })
}

export function resolveMobileNavItems(
  items: readonly PrimaryNavMobileItem[],
  config?: MobileMenuConfig | null,
  options?: { supportEnabled?: boolean },
): PrimaryNavMobileItem[] {
  return applyMobileMenuConfig(items, config ?? getMobileMenuConfig(), options)
}
