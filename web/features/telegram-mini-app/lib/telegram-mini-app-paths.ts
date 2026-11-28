/**
 * Paths for the L1 Telegram Mini App surface.
 * Every screen stays under /tg-mini-app so `isTelegramMiniAppPath` stays true and
 * L1 bottom navigation plus the mobile user widget stay hidden.
 * Generalized from the n9life gold pattern (n9life-tg-mini-app-paths.ts).
 */
import { stripLocalePrefix as stripLocale } from '@/lib/pathname-without-locale'

export const TG_MINI_APP_ROOT = '/tg-mini-app'

/** Store surface base inside the Mini App (see features/store/lib/store-surface.ts). */
export const TG_MINI_APP_STORE_BASE = `${TG_MINI_APP_ROOT}/store`
export const TG_MINI_APP_ORDERS_BASE = `${TG_MINI_APP_ROOT}/orders`

/** `/uk/tg-mini-app/store` to `/tg-mini-app/store`. Only supported locales are stripped. */
export function stripLocalePrefix(pathname: string): string {
  return stripLocale(String(pathname || '/'))
}

function normalize(pathname: string): string {
  const path = stripLocalePrefix(pathname.split(/[?#]/)[0] || '/')
  return path.length > 1 ? path.replace(/\/+$/, '') : path
}

/** Join a sub path onto the Mini App root: `tgMiniAppPath('store/cart')` to `/tg-mini-app/store/cart`. */
export function tgMiniAppPath(sub = ''): string {
  const clean = String(sub).replace(/^\/+/, '').replace(/\/+$/, '')
  return clean ? `${TG_MINI_APP_ROOT}/${clean}` : TG_MINI_APP_ROOT
}

export function isTgMiniAppRootPath(pathname: string): boolean {
  return normalize(pathname) === TG_MINI_APP_ROOT
}

/** Tab active state. The root tab matches only the root; other tabs match their subtree. */
export function isTgMiniAppTabPath(pathname: string, href: string): boolean {
  const path = normalize(pathname)
  const target = normalize(href)
  if (target === TG_MINI_APP_ROOT) return path === target
  return path === target || path.startsWith(`${target}/`)
}

/** Locale-agnostic hrefs must stay inside the Mini App surface. */
export function isTgMiniAppHref(href: string): boolean {
  const path = normalize(href)
  return path === TG_MINI_APP_ROOT || path.startsWith(`${TG_MINI_APP_ROOT}/`)
}

/**
 * Logical parent for the BackButton. `parents` maps a locale-agnostic path prefix
 * to its parent (longest prefix wins). Fallback: drop the last segment, never above root.
 * Returns null on the root (no BackButton at the root screen).
 */
export function resolveTgMiniAppParent(
  pathname: string,
  parents: Record<string, string> = {},
): string | null {
  const path = normalize(pathname)
  if (path === TG_MINI_APP_ROOT || !isTgMiniAppHref(path)) return null

  const keys = Object.keys(parents)
    .map((k) => normalize(k))
    .sort((a, b) => b.length - a.length)
  for (const key of keys) {
    if (path === key || path.startsWith(`${key}/`)) {
      const original = Object.keys(parents).find((k) => normalize(k) === key)
      if (original) return parents[original]
    }
  }

  const segments = path.split('/').filter(Boolean)
  segments.pop()
  const parent = `/${segments.join('/')}`
  return isTgMiniAppHref(parent) ? parent : TG_MINI_APP_ROOT
}
