import 'server-only'

const TTL_MS = 45_000

type RedisClient = {
  set: (key: string, value: string, options?: { PX?: number }) => Promise<string | null>
  get: (key: string) => Promise<string | null>
}

const memory = new Map<string, { value: 'visible' | 'hidden'; expiresAt: number }>()
let clientPromise: Promise<RedisClient | null> | null = null

function keyFor(userId: string) {
  return `user:visible:${userId}`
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

export type UserVisibility = 'visible' | 'hidden' | 'unknown'

export async function readUserVisibility(userId: string): Promise<UserVisibility> {
  const client = await getRedisClient()
  if (client) {
    try {
      const raw = await client.get(keyFor(userId))
      if (raw === 'visible' || raw === 'hidden') return raw
      return 'unknown'
    } catch {
      /* memory */
    }
  }
  const entry = memory.get(keyFor(userId))
  if (!entry || entry.expiresAt <= Date.now()) return 'unknown'
  return entry.value
}

export async function writeUserVisibility(userId: string, visible: boolean): Promise<void> {
  const value = visible ? 'visible' : 'hidden'
  const client = await getRedisClient()
  if (client) {
    try {
      await client.set(keyFor(userId), value, { PX: TTL_MS })
      return
    } catch {
      /* memory */
    }
  }
  memory.set(keyFor(userId), { value, expiresAt: Date.now() + TTL_MS })
}
