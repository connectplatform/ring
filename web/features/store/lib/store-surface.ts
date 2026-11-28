/**
 * Store surface: where L1 store clients link to.
 * Web keeps `/store` (identical hrefs to ROUTES.*). A Mini App surface such as
 * `/tg-mini-app/store` keeps every internal link inside the Mini App.
 * Paths are locale-agnostic; `buildStoreHrefs` applies `withLocale` like ROUTES.
 */
import { withLocale } from '@/constants/routes'
import type { Locale } from '@/i18n/shared'

export type StoreSurface = {
  /** Stable id for analytics and tests (`web`, `tg-mini-app`, ...). */
  id: string
  /** Catalog base. Product, cart, checkout and vendor storefront hang off it. */
  basePath: string
  /** Buyer orders list base (order details at `<ordersPath>/<id>`). */
  ordersPath: string
}

export const WEB_STORE_SURFACE: StoreSurface = {
  id: 'web',
  basePath: '/store',
  ordersPath: '/store/orders',
}

export type StoreSurfacePaths = {
  store: string
  category: (slug: string) => string
  product: (id: string) => string
  cart: string
  checkout: string
  checkoutProcessing: string
  checkoutStatus: (status: string) => string
  orders: string
  order: (id: string) => string
  vendor: (vendorId: string) => string
}

function trimSlash(path: string): string {
  return path.length > 1 ? path.replace(/\/+$/, '') : path
}

/** Locale-agnostic paths for a surface. */
export function storeSurfacePaths(surface: StoreSurface = WEB_STORE_SURFACE): StoreSurfacePaths {
  const base = trimSlash(surface.basePath)
  const orders = trimSlash(surface.ordersPath)
  return {
    store: base,
    category: (slug) => `${base}?category=${encodeURIComponent(slug)}`,
    product: (id) => `${base}/${id}`,
    cart: `${base}/cart`,
    checkout: `${base}/checkout`,
    checkoutProcessing: `${base}/checkout/processing`,
    checkoutStatus: (status) => `${base}/checkout/${status}`,
    orders,
    order: (id) => `${orders}/${id}`,
    vendor: (vendorId) => `${base}/vendors/${vendorId}`,
  }
}

function localize(locale: Locale, path: string): string {
  const [p, q] = path.split('?')
  const withL = withLocale(locale, p)
  return q ? `${withL}?${q}` : withL
}

/** Localized hrefs (`localePrefix: as-needed`, same as ROUTES.STORE and friends). */
export function buildStoreHrefs(locale: Locale, surface: StoreSurface = WEB_STORE_SURFACE): StoreSurfacePaths {
  const p = storeSurfacePaths(surface)
  return {
    store: localize(locale, p.store),
    category: (slug) => localize(locale, p.category(slug)),
    product: (id) => localize(locale, p.product(id)),
    cart: localize(locale, p.cart),
    checkout: localize(locale, p.checkout),
    checkoutProcessing: localize(locale, p.checkoutProcessing),
    checkoutStatus: (status) => localize(locale, p.checkoutStatus(status)),
    orders: localize(locale, p.orders),
    order: (id) => localize(locale, p.order(id)),
    vendor: (vendorId) => localize(locale, p.vendor(vendorId)),
  }
}

/**
 * Same-origin, path-only return target (`/uk/tg-mini-app/store/checkout/processing`).
 * Rejects protocol-relative, backslash, scheme and control-character input.
 */
export function isSafeReturnPath(path: string | null | undefined): path is string {
  if (typeof path !== 'string' || !path.startsWith('/')) return false
  if (path.startsWith('//') || path.includes('\\')) return false
  if (/[\u0000-\u001f\u007f]/.test(path)) return false
  return !/^\/[a-z][a-z0-9+.-]*:/i.test(path)
}

/**
 * WayForPay / PayPal return URL for the checkout processing screen.
 * `returnPath` (already localized) wins when safe; otherwise `/<locale><surface>/checkout/processing`.
 * The order id placeholder is replaced server-side (store-checkout-payment.ts).
 */
export function buildCheckoutReturnUrl(
  origin: string,
  locale: Locale,
  surface: StoreSurface = WEB_STORE_SURFACE,
  returnPath?: string | null,
): string {
  const path = isSafeReturnPath(returnPath)
    ? returnPath
    : `/${locale}${trimSlash(surface.basePath)}/checkout/processing`
  const sep = path.includes('?') ? '&' : '?'
  return `${origin}${path}${sep}orderId=PENDING`
}
