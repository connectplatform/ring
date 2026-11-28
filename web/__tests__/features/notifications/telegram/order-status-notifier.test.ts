/**
 * @jest-environment node
 */
import { beforeEach, describe, expect, it, jest } from '@jest/globals'

jest.mock('server-only', () => ({}), { virtual: true })

import {
  notifyOrderStatusTelegram,
  readOrderTelegramLog,
  resolveLinkedTelegramId,
  type OrderStatusNotifierDeps,
  type OrderTelegramLog,
} from '@/features/notifications/channels/telegram/order-status-notifier'
import { telegramSendMessage, type TelegramFetch } from '@/features/notifications/channels/telegram/bot-api'
import { createTelegramSendQueue } from '@/features/notifications/channels/telegram/send-queue'
import { resolveTelegramOrderMessagesConfig } from '@/features/notifications/channels/telegram/order-status-config'
import type { TelegramOrderMessagesPref } from '@/features/telegram-mini-app/services/order-message-preferences'
import en from '@/locales/en/telegram-mini-app.json'
import uk from '@/locales/uk/telegram-mini-app.json'

type Json = Record<string, unknown>

function makeDeps(over: Partial<OrderStatusNotifierDeps> = {}) {
  const orders: Record<string, Json> = {
    o1: {
      id: 'o1',
      userId: 'u1',
      status: 'paid',
      total: 90,
      items: [{ name: 'Honey', quantity: 3 }],
    },
  }
  const users: Record<string, Json> = {
    u1: { id: 'u1', communication: { telegramId: '777' }, settings: { language: 'uk' } },
  }
  let pref: TelegramOrderMessagesPref = {
    optedOut: false,
    botStarted: true,
    reachable: true,
    telegramId: '777',
    updatedAt: '',
  }
  const sent: { token: string; chatId: string; text: string; options: Json }[] = []
  const deps: OrderStatusNotifierDeps = {
    config: () => resolveTelegramOrderMessagesConfig({ enabled: true }),
    botToken: () => 'TEST_TOKEN',
    loadOrder: async (id) => (orders[id] ? { ...orders[id] } : null),
    loadUser: async (id) => users[id] ?? null,
    getPref: async () => pref,
    markUnreachable: jest.fn(async () => {
      pref = { ...pref, reachable: false }
    }),
    claim: async (orderId, status, at) => {
      const log = readOrderTelegramLog(orders[orderId])
      if (log[status]) return false
      orders[orderId] = { ...orders[orderId], telegramNotifications: { ...log, [status]: { state: 'claimed', at } } }
      return true
    },
    record: async (orderId, status, entry) => {
      const log = readOrderTelegramLog(orders[orderId])
      orders[orderId] = { ...orders[orderId], telegramNotifications: { ...log, [status]: entry } }
    },
    loadMessages: async (locale) => (locale === 'uk' ? uk : en) as Json,
    siteBaseUrl: () => 'https://shop.example',
    mainCurrency: () => 'UAH',
    nativeAmount: (amount) => ({ amount: amount / 45, symbol: 'RING' }),
    trackingNumbers: (order) => (order.trackingNo ? [String(order.trackingNo)] : []),
    send: async (token, chatId, text, options) => {
      sent.push({ token, chatId, text, options: options as Json })
      return { ok: true, messageId: 42, attempts: 1 }
    },
    now: () => '2026-11-28T15:00:00.000Z',
    ...over,
  }
  return {
    deps,
    sent,
    orders,
    users,
    setPref: (p: Partial<TelegramOrderMessagesPref>) => {
      pref = { ...pref, ...p }
    },
  }
}

describe('notifyOrderStatusTelegram', () => {
  it('sends once to the linked id in the buyer locale with the order deep link', async () => {
    const h = makeDeps()
    expect(await notifyOrderStatusTelegram('o1', 'paid', h.deps)).toEqual({ result: 'sent', messageId: 42 })
    expect(h.sent).toHaveLength(1)
    expect(h.sent[0].chatId).toBe('777')
    expect(h.sent[0].token).toBe('TEST_TOKEN')
    expect(h.sent[0].text).toContain('Замовлення o1')
    expect(h.sent[0].text).toContain('2 RING')
    const markup = h.sent[0].options.reply_markup as { inline_keyboard: { web_app: { url: string } }[][] }
    expect(markup.inline_keyboard[0][0].web_app.url).toBe('https://shop.example/uk/tg-mini-app/orders/o1')
    expect((h.orders.o1.telegramNotifications as OrderTelegramLog).paid).toMatchObject({ state: 'sent', messageId: 42 })
  })

  it('is idempotent per (order, status): a retry or second emit does not resend', async () => {
    const h = makeDeps()
    await notifyOrderStatusTelegram('o1', 'paid', h.deps)
    expect(await notifyOrderStatusTelegram('o1', 'paid', h.deps)).toEqual({ result: 'skipped', reason: 'duplicate' })
    expect(h.sent).toHaveLength(1)
    // a different status on the same order still goes out
    await notifyOrderStatusTelegram('o1', 'processing', h.deps)
    expect(h.sent).toHaveLength(2)
  })

  it('loses a concurrent race at the claim step', async () => {
    const h = makeDeps()
    const [a, b] = await Promise.all([
      notifyOrderStatusTelegram('o1', 'completed', h.deps),
      notifyOrderStatusTelegram('o1', 'completed', h.deps),
    ])
    expect([a.result, b.result].sort()).toEqual(['sent', 'skipped'])
    expect(h.sent).toHaveLength(1)
  })

  it('on 403 marks the buyer unreachable, records it, and stops later sends', async () => {
    const send = jest.fn(async () => ({ ok: false, code: 403, description: 'Forbidden: bot was blocked by the user', attempts: 1 }))
    const h = makeDeps({ send })
    expect(await notifyOrderStatusTelegram('o1', 'paid', h.deps)).toEqual({ result: 'unreachable' })
    expect(h.deps.markUnreachable).toHaveBeenCalledWith('u1', '777')
    expect((h.orders.o1.telegramNotifications as OrderTelegramLog).paid).toMatchObject({ state: 'unreachable', code: 403 })
    expect(await notifyOrderStatusTelegram('o1', 'shipped', h.deps)).toEqual({ result: 'skipped', reason: 'unreachable' })
    expect(send).toHaveBeenCalledTimes(1)
  })

  it('records other failures without retrying past the queue', async () => {
    const h = makeDeps({ send: async () => ({ ok: false, code: 400, description: 'bad', attempts: 1 }) })
    expect(await notifyOrderStatusTelegram('o1', 'paid', h.deps)).toEqual({ result: 'failed', code: 400 })
    expect((h.orders.o1.telegramNotifications as OrderTelegramLog).paid?.state).toBe('failed')
  })

  it.each([
    ['disabled', { config: () => resolveTelegramOrderMessagesConfig({ enabled: false }) }],
    ['status-off', { config: () => resolveTelegramOrderMessagesConfig({ enabled: true, statuses: ['shipped'] }) }],
    ['no-token', { botToken: () => '' }],
  ] as const)('skips when %s', async (reason, over) => {
    const h = makeDeps(over as Partial<OrderStatusNotifierDeps>)
    expect(await notifyOrderStatusTelegram('o1', 'paid', h.deps)).toEqual({ result: 'skipped', reason })
    expect(h.sent).toHaveLength(0)
    expect(h.orders.o1.telegramNotifications).toBeUndefined()
  })

  it('skips opted-out, unlinked and non-buyer statuses without claiming', async () => {
    const h = makeDeps()
    h.setPref({ optedOut: true })
    expect(await notifyOrderStatusTelegram('o1', 'paid', h.deps)).toEqual({ result: 'skipped', reason: 'opted-out' })
    h.setPref({ optedOut: false, telegramId: '' })
    h.users.u1 = { id: 'u1' }
    expect(await notifyOrderStatusTelegram('o1', 'paid', h.deps)).toEqual({ result: 'skipped', reason: 'not-linked' })
    expect(await notifyOrderStatusTelegram('o1', 'new', h.deps)).toEqual({ result: 'skipped', reason: 'status' })
    expect(h.orders.o1.telegramNotifications).toBeUndefined()
  })

  it('adds the tracking number on shipped', async () => {
    const h = makeDeps()
    h.orders.o1.trackingNo = '20450012345678'
    await notifyOrderStatusTelegram('o1', 'shipped', h.deps)
    expect(h.sent[0].text).toContain('20450012345678')
  })
})

describe('resolveLinkedTelegramId', () => {
  it('prefers communication.telegramId, then legacy, then the bot pref, numeric only', () => {
    expect(resolveLinkedTelegramId({ communication: { telegramId: '1' }, telegramId: '2' })).toBe('1')
    expect(resolveLinkedTelegramId({ telegramId: 2 })).toBe('2')
    expect(resolveLinkedTelegramId({ communication: { telegramId: '@name' } }, { telegramId: '3' } as TelegramOrderMessagesPref)).toBe('3')
    expect(resolveLinkedTelegramId(null)).toBeNull()
  })
})

describe('mocked Bot API integration (real queue + real client)', () => {
  let calls: { url: string; body: Json }[]
  let replies: { status: number; body: Json }[]
  const fakeFetch: TelegramFetch = async (url, init) => {
    calls.push({ url, body: JSON.parse(init.body) })
    const r = replies.shift() ?? { status: 200, body: { ok: true, result: { message_id: 1 } } }
    return { status: r.status, json: async () => r.body }
  }

  beforeEach(() => {
    calls = []
    replies = []
  })

  function realSend() {
    const q = createTelegramSendQueue({ sleep: async () => undefined, now: (() => { let t = 0; return () => (t += 1000) })() })
    return (token: string, chatId: string, text: string, options: Json) =>
      q.enqueue(chatId, () => telegramSendMessage(token, chatId, text, options, fakeFetch))
  }

  it('posts sendMessage with HTML, the web_app keyboard, and retries a 429', async () => {
    replies = [
      { status: 429, body: { ok: false, error_code: 429, description: 'Too Many Requests', parameters: { retry_after: 1 } } },
      { status: 200, body: { ok: true, result: { message_id: 555 } } },
    ]
    const h = makeDeps({ send: realSend() })
    expect(await notifyOrderStatusTelegram('o1', 'paid', h.deps)).toEqual({ result: 'sent', messageId: 555 })
    expect(calls).toHaveLength(2)
    expect(calls[0].url).toBe('https://api.telegram.org/botTEST_TOKEN/sendMessage')
    expect(calls[1].body).toMatchObject({ chat_id: '777', parse_mode: 'HTML', disable_web_page_preview: true })
    expect(JSON.stringify(calls[1].body.reply_markup)).toContain('web_app')
    expect((h.orders.o1.telegramNotifications as OrderTelegramLog).paid).toMatchObject({ state: 'sent', attempts: 2 })
  })

  it('maps a Bot API 403 to unreachable without retrying', async () => {
    replies = [{ status: 403, body: { ok: false, error_code: 403, description: 'Forbidden: bot was blocked by the user' } }]
    const h = makeDeps({ send: realSend() })
    expect(await notifyOrderStatusTelegram('o1', 'paid', h.deps)).toEqual({ result: 'unreachable' })
    expect(calls).toHaveLength(1)
  })
})
