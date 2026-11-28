/**
 * Mini App `startapp` / bot `/start` payload grammar (routing only, never auth).
 *
 * Telegram allows `A-Za-z0-9_-` up to 512 chars; the kit accepts 1 to 64.
 * IDs with other characters are base64url-encoded with a `b` prefix after the
 * underscore (`product_b<base64url>`). A `b...` id is decoded only when the decoded
 * text contains a character outside the safe set, so plain ids that start with `b`
 * keep working (the encoder never encodes a safe id).
 *
 * | Param                         | Target (locale-agnostic)                     |
 * |-------------------------------|----------------------------------------------|
 * | (none) or unknown             | /tg-mini-app                                 |
 * | product_<id>                  | /tg-mini-app/store/<id>                      |
 * | vendor_<id>                   | /tg-mini-app/store/vendors/<id>              |
 * | cat_<slug>                    | /tg-mini-app/store?category=<slug>           |
 * | groupbuy, groupbuy_<id>       | /tg-mini-app/groupbuy[/<id>]                 |
 * | orders, order_<id>            | /tg-mini-app/orders[/<id>] (server checks)   |
 * | cart                          | /tg-mini-app/store/cart                      |
 * | vendorpanel                   | /tg-mini-app/vendor (server checks role)     |
 * | ref_<code>                    | /tg-mini-app?ref=<code> (proxy refcode flow) |
 */
import { TG_MINI_APP_ROOT, tgMiniAppPath } from './telegram-mini-app-paths'

export const START_PARAM_PATTERN = /^[A-Za-z0-9_-]{1,64}$/
const SAFE_ID = /^[A-Za-z0-9_-]+$/

export type StartParamKind =
  | 'home'
  | 'product'
  | 'vendor'
  | 'category'
  | 'groupbuy'
  | 'groupbuyItem'
  | 'orders'
  | 'order'
  | 'cart'
  | 'vendorPanel'
  | 'ref'

export type ParsedStartParam = {
  kind: StartParamKind
  /** Decoded id, slug or ref code when the kind carries one. */
  value?: string
  /** Locale-agnostic path under /tg-mini-app, without query. */
  path: string
  /** Locale-agnostic href including query (`/tg-mini-app/store?category=veg`). */
  href: string
  /** True when the raw input was empty, malformed or unknown (fell back to home). */
  fallback: boolean
}

const HOME: ParsedStartParam = {
  kind: 'home',
  path: TG_MINI_APP_ROOT,
  href: TG_MINI_APP_ROOT,
  fallback: false,
}

function base64UrlDecode(input: string): string | null {
  if (!/^[A-Za-z0-9_-]+$/.test(input)) return null
  const b64 = input.replace(/-/g, '+').replace(/_/g, '/')
  const padded = b64 + '='.repeat((4 - (b64.length % 4)) % 4)
  try {
    const binary =
      typeof atob === 'function' ? atob(padded) : Buffer.from(padded, 'base64').toString('binary')
    const bytes = Uint8Array.from(binary, (c) => c.charCodeAt(0))
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes)
  } catch {
    return null
  }
}

function base64UrlEncode(input: string): string {
  const bytes = new TextEncoder().encode(input)
  let binary = ''
  bytes.forEach((b) => {
    binary += String.fromCharCode(b)
  })
  const b64 = typeof btoa === 'function' ? btoa(binary) : Buffer.from(binary, 'binary').toString('base64')
  return b64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

/** Decode a payload id: `b<base64url>` only when it hides unsafe characters. */
export function decodeStartParamId(raw: string): string | null {
  if (!raw || !SAFE_ID.test(raw)) return null
  if (raw.length > 1 && raw.startsWith('b')) {
    const decoded = base64UrlDecode(raw.slice(1))
    if (decoded && !SAFE_ID.test(decoded) && /^[^\u0000-\u001f\u007f]+$/.test(decoded)) {
      return decoded
    }
  }
  return raw
}

/** Encode an id for a payload (plain when already safe). */
export function encodeStartParamId(id: string): string {
  const value = String(id)
  return SAFE_ID.test(value) ? value : `b${base64UrlEncode(value)}`
}

function seg(value: string): string {
  return encodeURIComponent(value)
}

function result(kind: StartParamKind, path: string, value?: string, query?: string): ParsedStartParam {
  return { kind, value, path, href: query ? `${path}?${query}` : path, fallback: false }
}

/** Parse a raw `start_param` / `/start` payload into a Mini App route. Unknown input goes home. */
export function parseStartParam(raw: string | null | undefined): ParsedStartParam {
  const input = String(raw ?? '').trim()
  if (!input) return HOME
  if (!START_PARAM_PATTERN.test(input)) return { ...HOME, fallback: true }

  switch (input) {
    case 'groupbuy':
      return result('groupbuy', tgMiniAppPath('groupbuy'))
    case 'orders':
      return result('orders', tgMiniAppPath('orders'))
    case 'cart':
      return result('cart', tgMiniAppPath('store/cart'))
    case 'vendorpanel':
      return result('vendorPanel', tgMiniAppPath('vendor'))
    default:
      break
  }

  const sep = input.indexOf('_')
  if (sep <= 0 || sep === input.length - 1) return { ...HOME, fallback: true }
  const prefix = input.slice(0, sep)
  const id = decodeStartParamId(input.slice(sep + 1))
  if (!id) return { ...HOME, fallback: true }

  switch (prefix) {
    case 'product':
      return result('product', tgMiniAppPath(`store/${seg(id)}`), id)
    case 'vendor':
      return result('vendor', tgMiniAppPath(`store/vendors/${seg(id)}`), id)
    case 'cat':
      return result('category', tgMiniAppPath('store'), id, `category=${seg(id)}`)
    case 'groupbuy':
      return result('groupbuyItem', tgMiniAppPath(`groupbuy/${seg(id)}`), id)
    case 'order':
      return result('order', tgMiniAppPath(`orders/${seg(id)}`), id)
    case 'ref':
      return result('ref', TG_MINI_APP_ROOT, id, `ref=${seg(id)}`)
    default:
      return { ...HOME, fallback: true }
  }
}

export type StartParamTarget =
  | { kind: 'home' | 'groupbuy' | 'orders' | 'cart' | 'vendorPanel' }
  | { kind: 'product' | 'vendor' | 'category' | 'groupbuyItem' | 'order' | 'ref'; value: string }

const PREFIX_BY_KIND: Record<string, string> = {
  product: 'product',
  vendor: 'vendor',
  category: 'cat',
  groupbuyItem: 'groupbuy',
  order: 'order',
  ref: 'ref',
}

const FIXED_BY_KIND: Record<string, string> = {
  home: '',
  groupbuy: 'groupbuy',
  orders: 'orders',
  cart: 'cart',
  vendorPanel: 'vendorpanel',
}

/** Build a payload for share links. Returns '' for home. Throws when the result exceeds 64 chars. */
export function buildStartParam(target: StartParamTarget): string {
  if (target.kind in FIXED_BY_KIND) return FIXED_BY_KIND[target.kind]
  const prefix = PREFIX_BY_KIND[target.kind]
  const value = (target as { value: string }).value
  const payload = `${prefix}_${encodeStartParamId(value)}`
  if (!START_PARAM_PATTERN.test(payload)) {
    throw new Error('start param too long or invalid')
  }
  return payload
}

/** `https://t.me/<bot>/<app>?startapp=<payload>` (no query when payload is empty). */
export function buildMiniAppDeepLink(botUsername: string, appShortName: string, payload = ''): string {
  const bot = botUsername.replace(/^@/, '')
  const base = `https://t.me/${bot}/${appShortName}`
  return payload ? `${base}?startapp=${payload}` : base
}

/** Read the start param in the client: initDataUnsafe first, then `tgWebAppStartParam` in the URL. */
export function readStartParamFromLocation(
  search: string,
  hash: string,
  unsafeStartParam?: string | null,
): string | null {
  if (typeof unsafeStartParam === 'string' && unsafeStartParam.trim()) return unsafeStartParam.trim()
  const query = new URLSearchParams(search.startsWith('?') ? search.slice(1) : search)
  const fromQuery = query.get('tgWebAppStartParam')
  if (fromQuery) return fromQuery
  const hashParams = new URLSearchParams(hash.startsWith('#') ? hash.slice(1) : hash)
  return hashParams.get('tgWebAppStartParam')
}
