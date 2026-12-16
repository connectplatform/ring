/**
 * TURN REST (draft-uberti-behave-turn-rest) HMAC-SHA1 credentials.
 *
 * HMAC is used instead of calling in-cluster stunner-auth
 * (stunner-system/stunner-auth:8088 /ice) so this route does not take an
 * extra network hop, works the same in every clone (including those without
 * cluster DNS to stunner-auth), and only needs WEBRTC_TURN_AUTH_SECRET in
 * the clone Secret. stunner-auth would be preferable later if we want one
 * place to rotate the algorithm or TTL without shipping L1, or to avoid
 * giving each app replica the shared secret.
 *
 * Env names (same in every clone; override values in the clone Secret /
 * ConfigMap, not the names):
 *   WEBRTC_TURN_AUTH_SECRET     shared REST secret (preferred)
 *   WEBRTC_TURN_TTL_SECONDS     default 600
 *   WEBRTC_TURN_URL / WEBRTC_TURN_URLS
 *   WEBRTC_STUN_URL             default stun:stun.l.google.com:19302
 *   WEBRTC_TURN_USERNAME / WEBRTC_TURN_CREDENTIAL  legacy static pair
 */
import { createHmac } from 'crypto'

export const DEFAULT_TURN_TTL_SECONDS = 600
export const MIN_TURN_TTL_SECONDS = 60
export const MAX_TURN_TTL_SECONDS = 3600

export function parseTurnTtlSeconds(raw?: string | null): number {
  if (raw == null || raw.trim() === '') return DEFAULT_TURN_TTL_SECONDS
  const n = Number.parseInt(raw, 10)
  if (!Number.isFinite(n)) return DEFAULT_TURN_TTL_SECONDS
  return Math.min(MAX_TURN_TTL_SECONDS, Math.max(MIN_TURN_TTL_SECONDS, n))
}

/** Split comma- or whitespace-separated ICE URLs, de-duplicated, order kept. */
export function parseIceUrlList(raw?: string | null): string[] {
  if (!raw) return []
  const seen = new Set<string>()
  const out: string[] = []
  for (const part of raw.split(/[\s,]+/)) {
    const url = part.trim()
    if (url && !seen.has(url)) {
      seen.add(url)
      out.push(url)
    }
  }
  return out
}

export function resolveTurnUrls(urls?: string | null, url?: string | null): string[] {
  const seen = new Set<string>()
  const out: string[] = []
  for (const item of [...parseIceUrlList(urls), ...parseIceUrlList(url)]) {
    if (!seen.has(item)) {
      seen.add(item)
      out.push(item)
    }
  }
  return out
}

export function buildTurnRestUsername(expiryUnix: number, userId: string): string {
  return `${expiryUnix}:${userId}`
}

export function buildTurnRestCredential(secret: string, username: string): string {
  return createHmac('sha1', secret).update(username).digest('base64')
}

export function mintTurnRestCredentials(opts: {
  secret: string
  userId: string
  ttlSeconds: number
  nowMs?: number
}): { username: string; credential: string; ttl: number; expiryUnix: number } {
  const ttl = Math.min(
    MAX_TURN_TTL_SECONDS,
    Math.max(MIN_TURN_TTL_SECONDS, Math.trunc(opts.ttlSeconds)),
  )
  const expiryUnix = Math.floor((opts.nowMs ?? Date.now()) / 1000) + ttl
  const username = buildTurnRestUsername(expiryUnix, opts.userId)
  const credential = buildTurnRestCredential(opts.secret, username)
  return { username, credential, ttl, expiryUnix }
}
