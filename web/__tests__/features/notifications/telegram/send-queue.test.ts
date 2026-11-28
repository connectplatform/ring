import { describe, expect, it, jest } from '@jest/globals'
import { createTelegramSendQueue } from '@/features/notifications/channels/telegram/send-queue'
import type { TelegramSendResult } from '@/features/notifications/channels/telegram/bot-api'

function fakeClock() {
  let t = 0
  const sleeps: number[] = []
  return {
    now: () => t,
    sleep: async (ms: number) => {
      sleeps.push(ms)
      t += ms
    },
    sleeps,
  }
}

describe('telegram send queue', () => {
  it('spaces sends to the same chat by the per-chat interval', async () => {
    const clock = fakeClock()
    const q = createTelegramSendQueue({ now: clock.now, sleep: clock.sleep, perChatIntervalMs: 1000 })
    const at: number[] = []
    const send = async (): Promise<TelegramSendResult> => {
      at.push(clock.now())
      return { ok: true }
    }
    await Promise.all([q.enqueue('1', send), q.enqueue('1', send), q.enqueue('1', send)])
    expect(at).toEqual([0, 1000, 2000])
  })

  it('caps the global rate per rolling second', async () => {
    const clock = fakeClock()
    const q = createTelegramSendQueue({ now: clock.now, sleep: clock.sleep, globalPerSecond: 2 })
    const at: number[] = []
    const send = async (): Promise<TelegramSendResult> => {
      at.push(clock.now())
      return { ok: true }
    }
    await Promise.all(['a', 'b', 'c'].map((chat) => q.enqueue(chat, send)))
    // Two sends fit the first second; only the third chat had to wait for the window.
    expect(clock.sleeps).toEqual([1000])
    expect(at).toHaveLength(3)
  })

  it('retries 429 honouring retry_after and 5xx with backoff, then succeeds', async () => {
    const clock = fakeClock()
    const q = createTelegramSendQueue({ now: clock.now, sleep: clock.sleep, baseBackoffMs: 500 })
    const results: TelegramSendResult[] = [
      { ok: false, code: 429, description: 'Too Many Requests', retryAfter: 3 },
      { ok: false, code: 502, description: 'Bad Gateway' },
      { ok: true, messageId: 9 },
    ]
    const send = jest.fn(async () => results.shift()!)
    const res = await q.enqueue('1', send)
    expect(res).toMatchObject({ ok: true, messageId: 9, attempts: 3 })
    expect(clock.sleeps).toContain(3000)
    expect(clock.sleeps).toContain(1000)
  })

  it('does not retry 403 or 400', async () => {
    const clock = fakeClock()
    const q = createTelegramSendQueue({ now: clock.now, sleep: clock.sleep })
    const forbidden = jest.fn(async (): Promise<TelegramSendResult> => ({ ok: false, code: 403, description: 'blocked' }))
    expect(await q.enqueue('1', forbidden)).toMatchObject({ ok: false, code: 403, attempts: 1 })
    const bad = jest.fn(async (): Promise<TelegramSendResult> => ({ ok: false, code: 400, description: 'bad' }))
    expect(await q.enqueue('2', bad)).toMatchObject({ code: 400, attempts: 1 })
    expect(forbidden).toHaveBeenCalledTimes(1)
    expect(bad).toHaveBeenCalledTimes(1)
  })

  it('gives up after maxAttempts on persistent network errors', async () => {
    const clock = fakeClock()
    const q = createTelegramSendQueue({ now: clock.now, sleep: clock.sleep, maxAttempts: 3 })
    const send = jest.fn(async (): Promise<TelegramSendResult> => {
      throw new Error('ECONNRESET')
    })
    expect(await q.enqueue('1', send)).toMatchObject({ ok: false, code: 0, attempts: 3 })
    expect(q.pending()).toBe(0)
  })
})
