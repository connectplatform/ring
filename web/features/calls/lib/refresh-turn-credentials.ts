import { fetchIceServers } from '@/features/calls/lib/fetch-ice-servers'

const MIN_DELAY_MS = 5_000
const RETRY_MS = 15_000

/**
 * Before ephemeral TURN credentials expire, refetch and apply them on the
 * live PeerConnection, then restart ICE. Returns a cancel function.
 */
export function scheduleTurnCredentialRefresh(
  getPc: () => RTCPeerConnection | null,
  ttlSeconds: number | undefined,
): () => void {
  if (ttlSeconds == null || ttlSeconds <= 0) return () => {}

  let cancelled = false
  let timer: ReturnType<typeof setTimeout> | null = null

  const arm = (ttl: number) => {
    const lifetimeMs = ttl * 1000
    const marginMs = Math.min(60_000, Math.max(MIN_DELAY_MS, lifetimeMs * 0.15))
    const delay = Math.max(MIN_DELAY_MS, lifetimeMs - marginMs)
    timer = setTimeout(() => {
      void tick()
    }, delay)
  }

  const tick = async () => {
    if (cancelled) return
    const pc = getPc()
    if (!pc || pc.connectionState === 'closed') return
    try {
      const next = await fetchIceServers({ force: true })
      if (cancelled) return
      const live = getPc()
      if (!live || live.connectionState === 'closed') return
      live.setConfiguration({ iceServers: next.iceServers })
      live.restartIce()
      if (next.ttl) arm(next.ttl)
    } catch {
      if (!cancelled) {
        timer = setTimeout(() => {
          void tick()
        }, RETRY_MS)
      }
    }
  }

  arm(ttlSeconds)

  return () => {
    cancelled = true
    if (timer != null) clearTimeout(timer)
    timer = null
  }
}
