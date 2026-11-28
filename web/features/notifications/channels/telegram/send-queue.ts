/**
 * In-process send queue for Telegram notifications.
 * - Per chat: sends are serialized and spaced (Bot API: about 1 message/s per chat).
 * - Global: at most `globalPerSecond` sends in any rolling second (Bot API: about 30/s).
 * - Retry with exponential backoff on 429 (honours `retry_after`), 5xx and network errors.
 *   403 and other 4xx are final (the caller marks the chat unreachable on 403).
 *
 * Per pod: each replica has its own budget. Clones run 1 to 2 web pods, so the shared
 * Telegram limit holds in practice; a cross-pod limiter would need Redis (not used here).
 */
import { isTelegramRetryable, type TelegramSendResult } from './bot-api'

export type TelegramSendQueueOptions = {
  perChatIntervalMs?: number
  globalPerSecond?: number
  maxAttempts?: number
  baseBackoffMs?: number
  maxBackoffMs?: number
  now?: () => number
  sleep?: (ms: number) => Promise<void>
}

export type TelegramSendQueue = {
  enqueue: (chatId: string, send: () => Promise<TelegramSendResult>) => Promise<TelegramSendResult & { attempts: number }>
  /** Chats with queued or running work (tests and diagnostics). */
  pending: () => number
}

const MAX_TRACKED_CHATS = 5000

export function createTelegramSendQueue(options: TelegramSendQueueOptions = {}): TelegramSendQueue {
  const perChatIntervalMs = options.perChatIntervalMs ?? 1000
  const globalPerSecond = options.globalPerSecond ?? 30
  const maxAttempts = Math.max(1, options.maxAttempts ?? 4)
  const baseBackoffMs = options.baseBackoffMs ?? 1000
  const maxBackoffMs = options.maxBackoffMs ?? 30_000
  const now = options.now ?? Date.now
  const sleep = options.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)))

  const chatNextAt = new Map<string, number>()
  const chatChains = new Map<string, Promise<unknown>>()
  const sentAt: number[] = []

  function pruneChats(t: number) {
    if (chatNextAt.size < MAX_TRACKED_CHATS) return
    for (const [chat, at] of chatNextAt) {
      if (at <= t) chatNextAt.delete(chat)
    }
  }

  async function acquireSlot(chatId: string): Promise<void> {
    for (;;) {
      const t = now()
      while (sentAt.length > 0 && sentAt[0] <= t - 1000) sentAt.shift()
      const chatWait = (chatNextAt.get(chatId) ?? 0) - t
      const globalWait = sentAt.length >= globalPerSecond ? sentAt[0] + 1000 - t : 0
      const wait = Math.max(chatWait, globalWait)
      if (wait <= 0) {
        sentAt.push(t)
        pruneChats(t)
        chatNextAt.set(chatId, t + perChatIntervalMs)
        return
      }
      await sleep(wait)
    }
  }

  async function run(
    chatId: string,
    send: () => Promise<TelegramSendResult>,
  ): Promise<TelegramSendResult & { attempts: number }> {
    let last: TelegramSendResult = { ok: false, code: 0, description: 'not sent' }
    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      await acquireSlot(chatId)
      last = await send().catch(
        (error): TelegramSendResult => ({
          ok: false,
          code: 0,
          description: error instanceof Error ? error.message : 'send failed',
        }),
      )
      if (last.ok || !isTelegramRetryable(last) || attempt === maxAttempts) {
        return { ...last, attempts: attempt }
      }
      const retryAfterMs = last.retryAfter ? last.retryAfter * 1000 : 0
      const backoff = Math.min(baseBackoffMs * 2 ** (attempt - 1), maxBackoffMs)
      const delay = Math.max(retryAfterMs, backoff)
      if (retryAfterMs) chatNextAt.set(chatId, now() + retryAfterMs)
      await sleep(delay)
    }
    return { ...last, attempts: maxAttempts }
  }

  return {
    enqueue(chatId, send) {
      const prev = chatChains.get(chatId) ?? Promise.resolve()
      const job = prev.catch(() => undefined).then(() => run(chatId, send))
      chatChains.set(chatId, job)
      void job.finally(() => {
        if (chatChains.get(chatId) === job) chatChains.delete(chatId)
      }).catch(() => undefined)
      return job
    },
    pending: () => chatChains.size,
  }
}

let shared: TelegramSendQueue | null = null

/** Process-wide queue used by the order status notifier. */
export function getSharedTelegramSendQueue(): TelegramSendQueue {
  if (!shared) shared = createTelegramSendQueue()
  return shared
}
