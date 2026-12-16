import { NextResponse, connection } from 'next/server'
import { auth } from '@/auth'
import { keyFromRequest, rateLimit } from '@/lib/rate-limit'
import {
  mintTurnRestCredentials,
  parseTurnTtlSeconds,
  resolveTurnUrls,
} from '@/lib/webrtc/turn-rest-credentials'

type IceServer = {
  urls: string | string[]
  username?: string
  credential?: string
}

const ICE_RATE_MAX = 30
const ICE_RATE_WINDOW_MS = 10 * 60 * 1000
const NO_STORE = { 'Cache-Control': 'no-store' as const }

let loggedLegacyStaticTurn = false
let loggedTurnUrlWithoutAuth = false

function json(body: unknown, status = 200, extraHeaders?: HeadersInit) {
  return NextResponse.json(body, {
    status,
    headers: { ...NO_STORE, ...extraHeaders },
  })
}

/**
 * Authenticated ICE server config for WebRTC calls.
 * TURN credentials stay server-side (never NEXT_PUBLIC_*).
 *
 * Modes, chosen by env:
 * 1. WEBRTC_TURN_AUTH_SECRET set: short-lived TURN REST credentials.
 * 2. Secret unset but WEBRTC_TURN_USERNAME/CREDENTIAL set: legacy static pair.
 * 3. Neither: STUN-only (no TURN entry).
 */
export async function GET(request: Request) {
  await connection()

  const session = await auth()
  const userId = session?.user?.id?.trim()
  if (!userId) {
    return json({ error: 'Unauthorized' }, 401)
  }

  const rl = rateLimit(
    `ice-servers:${keyFromRequest(request, userId)}`,
    ICE_RATE_MAX,
    ICE_RATE_WINDOW_MS,
  )
  if (!rl.ok) {
    const retryAfter = Math.max(1, Math.ceil((rl.resetAt - Date.now()) / 1000))
    return json({ error: 'Too many requests' }, 429, {
      'Retry-After': String(retryAfter),
    })
  }

  const stunUrl = process.env.WEBRTC_STUN_URL?.trim() || 'stun:stun.l.google.com:19302'
  const turnUrls = resolveTurnUrls(process.env.WEBRTC_TURN_URLS, process.env.WEBRTC_TURN_URL)
  const authSecret = process.env.WEBRTC_TURN_AUTH_SECRET?.trim()
  const legacyUsername = process.env.WEBRTC_TURN_USERNAME?.trim()
  const legacyCredential = process.env.WEBRTC_TURN_CREDENTIAL?.trim()

  const iceServers: IceServer[] = [{ urls: stunUrl }]
  let turnConfigured = false
  let ttl: number | undefined

  if (authSecret && turnUrls.length > 0) {
    const minted = mintTurnRestCredentials({
      secret: authSecret,
      userId,
      ttlSeconds: parseTurnTtlSeconds(process.env.WEBRTC_TURN_TTL_SECONDS),
    })
    iceServers.push({
      urls: turnUrls.length === 1 ? turnUrls[0] : turnUrls,
      username: minted.username,
      credential: minted.credential,
    })
    turnConfigured = true
    ttl = minted.ttl
  } else if (legacyUsername && legacyCredential && turnUrls.length > 0) {
    if (!loggedLegacyStaticTurn) {
      loggedLegacyStaticTurn = true
      console.warn(
        '[webrtc] Static WEBRTC_TURN_USERNAME/CREDENTIAL are deprecated; set WEBRTC_TURN_AUTH_SECRET for ephemeral TURN REST credentials',
      )
    }
    iceServers.push({
      urls: turnUrls.length === 1 ? turnUrls[0] : turnUrls,
      username: legacyUsername,
      credential: legacyCredential,
    })
    turnConfigured = true
  } else if (turnUrls.length > 0 && !loggedTurnUrlWithoutAuth) {
    loggedTurnUrlWithoutAuth = true
    console.warn(
      '[webrtc] TURN URL is set but WEBRTC_TURN_AUTH_SECRET (and legacy username/credential) are unset; returning STUN-only',
    )
  }

  return json({
    success: true,
    data: {
      iceServers,
      turnConfigured,
      ...(ttl != null ? { ttl } : {}),
    },
  })
}
