import { apiClient, type ApiResponse } from '@/lib/api-client'

export type IceServersResult = {
  iceServers: RTCIceServer[]
  turnConfigured: boolean
  /** Lifetime of ephemeral TURN REST credentials, in seconds. Absent for legacy or STUN-only. */
  ttl?: number
}

type CacheEntry = IceServersResult & { fetchedAt: number }

const REFRESH_MARGIN_MS = 60_000
const STATIC_CACHE_MS = 10_000

let cache: CacheEntry | null = null
let inflight: Promise<IceServersResult> | null = null

function cacheRemainingMs(entry: CacheEntry, now: number): number | null {
  if (entry.ttl == null) {
    return STATIC_CACHE_MS - (now - entry.fetchedAt)
  }
  return entry.fetchedAt + entry.ttl * 1000 - now
}

export function isIceServersCacheFresh(
  entry: { ttl?: number; fetchedAt: number } | null,
  now = Date.now(),
  minRemainingMs = REFRESH_MARGIN_MS,
): boolean {
  if (!entry) return false
  const remaining = cacheRemainingMs(entry as CacheEntry, now)
  return remaining != null && remaining > minRemainingMs
}

/** Drop the module cache (tests, or after a forced sign-out). */
export function clearIceServersCache(): void {
  cache = null
}

/**
 * Authenticated ICE config from GET /api/webrtc/ice-servers.
 * TURN credentials stay server-side, never NEXT_PUBLIC_*.
 *
 * New PeerConnections should pass `force: true` so they do not reuse a
 * credential that is close to expiry. Concurrent callers share one in-flight
 * request. Cached results are reused only while remaining TTL is above 60s
 * (or 10s for legacy/STUN-only responses with no ttl).
 */
export async function fetchIceServers(opts?: {
  force?: boolean
}): Promise<IceServersResult> {
  const now = Date.now()
  if (!opts?.force && isIceServersCacheFresh(cache, now)) {
    return {
      iceServers: cache!.iceServers,
      turnConfigured: cache!.turnConfigured,
      ...(cache!.ttl != null ? { ttl: cache!.ttl } : {}),
    }
  }

  if (inflight) return inflight

  inflight = (async () => {
    const res: ApiResponse<{
      iceServers: RTCIceServer[]
      turnConfigured: boolean
      ttl?: number
    }> = await apiClient.get('/api/webrtc/ice-servers', {
      timeout: 8000,
      retries: 1,
    })

    if (!res.success || !res.data?.iceServers?.length) {
      throw new Error(res.error || 'ICE servers unavailable')
    }

    const result: IceServersResult = {
      iceServers: res.data.iceServers,
      turnConfigured: Boolean(res.data.turnConfigured),
      ...(typeof res.data.ttl === 'number' && res.data.ttl > 0
        ? { ttl: res.data.ttl }
        : {}),
    }
    cache = { ...result, fetchedAt: Date.now() }
    return result
  })()

  try {
    return await inflight
  } finally {
    inflight = null
  }
}
