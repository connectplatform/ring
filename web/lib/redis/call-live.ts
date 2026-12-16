/**
 * Connected-call heartbeat. Key `call:live:{callId}` holds each participant's
 * lastSeen. The key TTL is refreshed by either side. A side leaves when the
 * other participant's lastSeen is older than the stale window.
 */
import 'server-only'

export const CALL_LIVE_TTL_MS = 25_000
export const CALL_LIVE_STALE_MS = 20_000

type LiveRecord = { participants: Record<string, number> }

type RedisClient = {
  set: (key: string, value: string, options?: { PX?: number }) => Promise<string | null>
  get: (key: string) => Promise<string | null>
  del: (key: string) => Promise<number>
}

const memory = new Map<string, { value: string; expiresAt: number }>()
let clientPromise: Promise<RedisClient | null> | null = null

function keyFor(callId: string) {
  return `call:live:${callId}`
}

function prune(now: number) {
  for (const [k, entry] of memory) {
    if (entry.expiresAt <= now) memory.delete(k)
  }
}

async function getRedisClient(): Promise<RedisClient | null> {
  const url = process.env.REDIS_URL?.trim()
  if (!url) return null
  if (!clientPromise) {
    clientPromise = (async () => {
      try {
        const mod = await import('redis')
        const client = mod.createClient({ url })
        client.on('error', () => {})
        await client.connect()
        return client as unknown as RedisClient
      } catch {
        return null
      }
    })()
  }
  return clientPromise
}

async function readRaw(callId: string): Promise<string | null> {
  const client = await getRedisClient()
  if (client) {
    try {
      const raw = await client.get(keyFor(callId))
      if (raw) return raw
    } catch {
      /* fall through */
    }
  }
  const now = Date.now()
  prune(now)
  const entry = memory.get(keyFor(callId))
  if (!entry || entry.expiresAt <= now) return null
  return entry.value
}

async function writeRaw(callId: string, value: string) {
  const client = await getRedisClient()
  if (client) {
    try {
      await client.set(keyFor(callId), value, { PX: CALL_LIVE_TTL_MS })
      return
    } catch {
      /* fall through */
    }
  }
  memory.set(keyFor(callId), { value, expiresAt: Date.now() + CALL_LIVE_TTL_MS })
}

export async function touchCallLive(
  callId: string,
  userId: string,
): Promise<{ peerSeen: boolean; peerStale: boolean }> {
  const now = Date.now()
  let participants: Record<string, number> = {}
  const raw = await readRaw(callId)
  if (raw) {
    try {
      const parsed = JSON.parse(raw) as LiveRecord
      if (parsed?.participants && typeof parsed.participants === 'object') {
        participants = parsed.participants
      }
    } catch {
      participants = {}
    }
  }
  participants[userId] = now
  await writeRaw(callId, JSON.stringify({ participants }))
  const others = Object.entries(participants).filter(([id]) => id !== userId)
  if (others.length === 0) return { peerSeen: false, peerStale: false }
  const peerStale = others.some(([, ts]) => now - ts > CALL_LIVE_STALE_MS)
  return { peerSeen: true, peerStale }
}

export async function clearCallLive(callId: string): Promise<void> {
  memory.delete(keyFor(callId))
  const client = await getRedisClient()
  if (!client) return
  try {
    await client.del(keyFor(callId))
  } catch {
    /* ignore */
  }
}
