/**
 * Mini App aware paths for server components.
 * The proxy sets `x-pathname` (lib/proxy-intl.ts) to the request path, locale prefix included.
 * Pages re-exported under /tg-mini-app (for example /tg-mini-app/chart/numerology) therefore see
 * the Mini App path here, and links or login callbackUrls can stay inside the Mini App chrome.
 */
import { stripLocalePrefix } from '@/lib/pathname-without-locale'

export const TG_MINI_APP_ROOT_PATH = '/tg-mini-app'

/** Locale-agnostic path without query or hash. */
export function localeAgnosticPath(pathname: string | null | undefined): string {
  const raw = String(pathname || '').split(/[?#]/)[0] || '/'
  const stripped = stripLocalePrefix(raw.startsWith('/') ? raw : `/${raw}`)
  return stripped.length > 1 ? stripped.replace(/\/+$/, '') : stripped
}

export function isMiniAppRequestPath(pathname: string | null | undefined): boolean {
  const p = localeAgnosticPath(pathname)
  return p === TG_MINI_APP_ROOT_PATH || p.startsWith(`${TG_MINI_APP_ROOT_PATH}/`)
}

/**
 * Login callbackUrl target. Under /tg-mini-app returns the current Mini App path (locale
 * prefix kept as requested), otherwise the given web path unchanged.
 */
export function miniAppAwareCallbackPath(requestPathname: string | null | undefined, webPath: string): string {
  if (!requestPathname || !isMiniAppRequestPath(requestPathname)) return webPath
  const path = requestPathname.split(/[?#]/)[0]
  return path.startsWith('/') ? path : `/${path}`
}

/**
 * Maps a web path to its Mini App equivalent when the request is inside the Mini App.
 * `map` receives the locale-agnostic web path (for example `/entities/abc/edit`) and returns
 * the Mini App path, or null when there is no Mini App equivalent.
 */
export function miniAppAwareHref(
  requestPathname: string | null | undefined,
  webPath: string,
  map: (webPath: string) => string | null,
): string {
  if (!isMiniAppRequestPath(requestPathname)) return webPath
  return map(localeAgnosticPath(webPath)) ?? webPath
}

/** `/chart` to `/tg-mini-app/chart` inside the Mini App. */
export function miniAppChartHref(requestPathname: string | null | undefined): string {
  return isMiniAppRequestPath(requestPathname) ? `${TG_MINI_APP_ROOT_PATH}/chart` : '/chart'
}

const ENTITY_ACTION_RE = /^\/entities\/([^/]+)(?:\/(edit|delete))?$/

/**
 * Entity profile, edit and delete paths inside the Mini App live under /tg-mini-app/guru/<id>.
 * Returns null for paths that are not entity profile paths.
 */
export function miniAppGuruEntityPath(webPath: string): string | null {
  const m = ENTITY_ACTION_RE.exec(localeAgnosticPath(webPath))
  if (!m) return null
  const base = `${TG_MINI_APP_ROOT_PATH}/guru/${m[1]}`
  return m[2] ? `${base}/${m[2]}` : base
}
