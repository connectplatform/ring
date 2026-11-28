/**
 * @jest-environment node
 */
jest.mock('server-only', () => ({}), { virtual: true })

import {
  handlePublicBotCommand,
  parsePublicBotCommand,
  resetPublicBotRateLimit,
  resolveBotLocale,
  type PublicBotDeps,
  type PublicBotMessage,
} from '@/features/telegram-mini-app/services/public-bot'
import en from '@/locales/en/telegram-mini-app.json'
import uk from '@/locales/uk/telegram-mini-app.json'

type Sent = { chatId: string; text: string; options?: { reply_markup?: unknown } }

function deps(over: Partial<PublicBotDeps> = {}) {
  const sent: Sent[] = []
  let t = 0
  const d: PublicBotDeps = {
    sendMessage: async (chatId, text, options) => {
      sent.push({ chatId, text, options })
    },
    findUserByTelegramId: async (id) => (id === '100' ? { id: 'u1', settings: { language: 'uk' } } : null),
    listRecentOrders: async () => [
      { id: 'o1', status: 'shipped', total: 12.5 },
      { id: 'o2', status: 'paid' },
    ],
    setOrderMessagesOptOut: jest.fn(async () => undefined),
    markBotStarted: jest.fn(async () => undefined),
    loadMessages: async (locale) => (locale === 'uk' ? uk : en) as Record<string, unknown>,
    siteBaseUrl: () => 'https://shop.example',
    siteName: () => 'Shop <&>',
    currencySymbol: () => 'UAH',
    now: () => (t += 5000),
    ...over,
  }
  return { d, sent }
}

function msg(text: string, fromId = 100, type = 'private'): PublicBotMessage {
  return { message_id: 1, from: { id: fromId, language_code: 'en' }, chat: { id: fromId, type }, text }
}

beforeEach(() => resetPublicBotRateLimit())

describe('parsePublicBotCommand', () => {
  it('parses commands, payloads and @mentions of this bot only', () => {
    expect(parsePublicBotCommand('/start product_p1')).toEqual({ command: 'start', payload: 'product_p1' })
    expect(parsePublicBotCommand('/ORDERS@Demo_Bot', 'demo_bot')).toEqual({ command: 'orders', payload: '' })
    expect(parsePublicBotCommand('/orders@other_bot', 'demo_bot')).toBeNull()
    expect(parsePublicBotCommand('/deploy now')).toBeNull()
    expect(parsePublicBotCommand('hello')).toBeNull()
    expect(parsePublicBotCommand(undefined)).toBeNull()
  })
})

describe('resolveBotLocale', () => {
  it('stored language wins, then Telegram language_code, then default', () => {
    expect(resolveBotLocale({ settings: { language: 'ru' } }, 'en')).toBe('ru')
    expect(resolveBotLocale(null, 'uk')).toBe('uk')
    expect(typeof resolveBotLocale(null, 'xx')).toBe('string')
  })
})

describe('handlePublicBotCommand', () => {
  it('/start replies in the stored locale with an escaped site name and a web_app deep link', async () => {
    const { d, sent } = deps()
    expect(await handlePublicBotCommand(msg('/start product_p1'), { command: 'start', payload: 'product_p1' }, d)).toBe(true)
    expect(sent[0].text).toContain('Shop &lt;&amp;&gt;')
    expect(JSON.stringify(sent[0].options?.reply_markup)).toContain('https://shop.example/uk/tg-mini-app/store/p1')
    expect(d.markBotStarted).toHaveBeenCalledWith('u1', '100')
  })

  it('/orders lists recent orders with localized status, or explains when not linked', async () => {
    const { d, sent } = deps()
    await handlePublicBotCommand(msg('/orders'), { command: 'orders', payload: '' }, d)
    expect(sent[0].text).toContain('o1')
    expect(sent[0].text).toContain(String((uk as { orderStatus: { shipped: string } }).orderStatus.shipped))
    expect(sent[0].text).toContain('12.50 UAH')
    resetPublicBotRateLimit()
    await handlePublicBotCommand(msg('/orders', 200), { command: 'orders', payload: '' }, d)
    expect(sent[1].text).toBe(en.bot.orders.notLinked)
  })

  it('/stop_orders and /start_orders flip the opt-out for linked users', async () => {
    const { d, sent } = deps()
    await handlePublicBotCommand(msg('/stop_orders'), { command: 'stop_orders', payload: '' }, d)
    expect(d.setOrderMessagesOptOut).toHaveBeenCalledWith('u1', '100', true)
    resetPublicBotRateLimit()
    await handlePublicBotCommand(msg('/start_orders'), { command: 'start_orders', payload: '' }, d)
    expect(d.setOrderMessagesOptOut).toHaveBeenLastCalledWith('u1', '100', false)
    expect(sent).toHaveLength(2)
  })

  it('ignores groups and bots, and throttles bursts per chat', async () => {
    const { d, sent } = deps({ now: () => 1000 })
    expect(await handlePublicBotCommand(msg('/help', 100, 'group'), { command: 'help', payload: '' }, d)).toBe(false)
    const bot = { ...msg('/help'), from: { id: 100, is_bot: true } }
    expect(await handlePublicBotCommand(bot, { command: 'help', payload: '' }, d)).toBe(false)
    await handlePublicBotCommand(msg('/help'), { command: 'help', payload: '' }, d)
    expect(await handlePublicBotCommand(msg('/help'), { command: 'help', payload: '' }, d)).toBe(true)
    expect(sent).toHaveLength(1)
  })

  it('answers with the generic error copy when a dependency fails', async () => {
    const errSpy = jest.spyOn(console, 'error').mockImplementation(() => undefined)
    const { d, sent } = deps({ listRecentOrders: async () => { throw new Error('db down') } })
    expect(await handlePublicBotCommand(msg('/orders'), { command: 'orders', payload: '' }, d)).toBe(true)
    expect(sent[0].text).toBe(uk.bot.error)
    errSpy.mockRestore()
  })
})
