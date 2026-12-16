/**
 * Short presence for "I am on this class live page".
 * Go-to-class push skips a user while this key is fresh.
 */
import 'server-only'

const TTL_MS = 45_000

type RedisClient = {
  set: (key: string, value: string, options?: { PX?: number }) => Promise<string | null>
  get: (key: string) => Promise<string | null>
}

const memory = new Map<string, number>()
let clientPromise: Promise<RedisClient | null> | null = null

function keyFor(classId: string, userId: string) {
  return `school:live-present:${classId}:${userId}`
}

async function client(): Promise<RedisClient | null> {
  const url = process.env.REDIS_URL?.trim()
  if (!url) return null
  if (!clientPromise) {
    clientPromise = (async () => {
      try {
        const mod = await import('redis')
        const redis = mod.createClient({ url })
        redis.on('error', () => {})
        await redis.connect()
        return redis as unknown as RedisClient
      } catch {
        return null
      }
    })()
  }
  return clientPromise
}

export async function touchClassPresence(classId: string, userId: string): Promise<void> {
  const key = keyFor(classId, userId)
  const redis = await client()
  if (redis) {
    try {
      await redis.set(key, '1', { PX: TTL_MS })
      return
    } catch {
      /* memory fallback */
    }
  }
  memory.set(key, Date.now() + TTL_MS)
}

export async function isOnClassPage(classId: string, userId: string): Promise<boolean> {
  const key = keyFor(classId, userId)
  const redis = await client()
  if (redis) {
    try {
      const raw = await redis.get(key)
      if (raw) return true
    } catch {
      /* memory fallback */
    }
  }
  const exp = memory.get(key)
  return Boolean(exp && exp > Date.now())
}
