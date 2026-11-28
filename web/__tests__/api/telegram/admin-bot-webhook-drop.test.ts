/**
 * @jest-environment node
 *
 * Admin bot webhook routing: bad secret and non-whitelisted text are dropped silently,
 * public commands and my_chat_member are handled before the whitelist and never reach
 * the admin router.
 */
jest.mock('server-only', () => ({}), { virtual: true })

const mockValidate = jest.fn(() => true)
const mockIsWhitelisted = jest.fn(async () => false)
const mockLogFailed = jest.fn(async () => undefined)
const mockParseAdmin = jest.fn()
const mockHandlePublic = jest.fn(async () => true)
const mockHandleMember = jest.fn(async () => 'blocked')
const mockMiniCfg = { publicBotEnabled: true, botUsername: 'demo_bot' }
const mockOrdersCfg = { enabled: false, statuses: [] as string[] }

jest.mock('next/server', () => ({
  connection: async () => undefined,
  NextResponse: { json: (body: unknown, init?: { status?: number }) => ({ body, status: init?.status ?? 200 }) },
}))
jest.mock('@/lib/telegram/admin-bot/bot-config', () => ({ validateWebhookSecret: () => mockValidate(), sendMessage: jest.fn() }))
jest.mock('@/lib/telegram/admin-bot/whitelist', () => ({
  isWhitelisted: (id: string) => mockIsWhitelisted(id),
  getUserIdFromTelegramId: jest.fn(async () => 'admin'),
}))
jest.mock('@/lib/telegram/admin-bot/anthropic-router', () => ({
  parseAdminCommand: (...a: unknown[]) => mockParseAdmin(...a),
  validateToolInput: jest.fn(),
}))
jest.mock('@/lib/telegram/admin-bot/ring-api-executor', () => ({ executeCommand: jest.fn() }))
jest.mock('@/lib/telegram/admin-bot/response-formatter', () => ({ formatResponse: jest.fn() }))
jest.mock('@/lib/telegram/admin-bot/audit-logger', () => ({
  logInteraction: jest.fn(),
  logFailedRequest: (...a: unknown[]) => mockLogFailed(...a),
}))
jest.mock('@/features/auth/user-role', () => ({ assertKnownUserRole: (r: string) => r, UserRolesArray: { admin: 'admin' } }))
jest.mock('@/lib/database', () => ({ db: () => ({ findDocById: async () => ({ success: true, data: { role: 'admin', name: 'A' } }) }) }))
jest.mock('@/lib/telegram/admin-bot/news-callback-handler', () => ({ handleNewsCallback: jest.fn() }))
jest.mock('@/lib/telegram/stars-bot/payment-handler', () => ({
  handleStarsPreCheckout: jest.fn(),
  handleStarsSuccessfulPayment: jest.fn(),
}))
jest.mock('@/features/telegram-mini-app/lib/telegram-mini-app-config', () => ({
  getTelegramMiniAppConfig: () => mockMiniCfg,
}))
jest.mock('@/features/telegram-mini-app/services/public-bot', () => {
  const actual = jest.requireActual('@/features/telegram-mini-app/services/public-bot')
  return {
    parsePublicBotCommand: actual.parsePublicBotCommand,
    createDefaultPublicBotDeps: jest.fn(async () => ({})),
    handlePublicBotCommand: (...a: unknown[]) => mockHandlePublic(...a),
  }
})
jest.mock('@/features/telegram-mini-app/services/bot-membership', () => ({
  createDefaultBotMembershipDeps: jest.fn(async () => ({})),
  handleMyChatMember: (...a: unknown[]) => mockHandleMember(...a),
}))
jest.mock('@/features/notifications/channels/telegram/order-status-config', () => ({
  getTelegramOrderMessagesConfig: () => mockOrdersCfg,
}))

import { POST } from '@/app/api/telegram/admin-bot/webhook/route'

function req(update: unknown) {
  return {
    headers: { get: () => 'secret' },
    json: async () => update,
  } as unknown as Parameters<typeof POST>[0]
}

const text = (t: string, type = 'private') => ({
  update_id: 1,
  message: { message_id: 1, from: { id: 42, first_name: 'A' }, chat: { id: 42, type }, date: 0, text: t },
})

beforeEach(() => {
  jest.clearAllMocks()
  mockValidate.mockReturnValue(true)
  mockMiniCfg.publicBotEnabled = true
  mockOrdersCfg.enabled = false
})

describe('admin bot webhook drop rules', () => {
  it('drops an invalid secret before parsing anything', async () => {
    mockValidate.mockReturnValue(false)
    const res = (await POST(req(text('/start')))) as unknown as { status: number }
    expect(res.status).toBe(200)
    expect(mockLogFailed).toHaveBeenCalledWith(null, null, 'Invalid webhook secret token')
    expect(mockHandlePublic).not.toHaveBeenCalled()
  })

  it('drops non-command text from a non-whitelisted chat (no admin router)', async () => {
    await POST(req(text('delete all users')))
    expect(mockHandlePublic).not.toHaveBeenCalled()
    expect(mockIsWhitelisted).toHaveBeenCalledWith('42')
    expect(mockLogFailed).toHaveBeenCalledWith('42', 'delete all users', 'Telegram ID not whitelisted')
    expect(mockParseAdmin).not.toHaveBeenCalled()
  })

  it('handles public commands before the whitelist', async () => {
    await POST(req(text('/orders')))
    expect(mockHandlePublic).toHaveBeenCalledTimes(1)
    expect(mockIsWhitelisted).not.toHaveBeenCalled()
  })

  it('drops public commands to the whitelist path when the public bot is off', async () => {
    mockMiniCfg.publicBotEnabled = false
    await POST(req(text('/orders')))
    expect(mockHandlePublic).not.toHaveBeenCalled()
    expect(mockLogFailed).toHaveBeenCalledWith('42', '/orders', 'Telegram ID not whitelisted')
  })

  it('does not treat group commands as public', async () => {
    await POST(req(text('/orders', 'group')))
    expect(mockHandlePublic).not.toHaveBeenCalled()
  })

  it('routes my_chat_member to the membership handler and never to the whitelist', async () => {
    const update = { update_id: 2, my_chat_member: { chat: { id: 42, type: 'private' }, from: { id: 42 }, new_chat_member: { status: 'kicked' } } }
    await POST(req(update))
    expect(mockHandleMember).toHaveBeenCalledTimes(1)
    expect(mockIsWhitelisted).not.toHaveBeenCalled()
  })

  it('ignores my_chat_member when neither the public bot nor order messages are on', async () => {
    mockMiniCfg.publicBotEnabled = false
    const update = { update_id: 3, my_chat_member: { chat: { id: 42, type: 'private' }, from: { id: 42 }, new_chat_member: { status: 'member' } } }
    await POST(req(update))
    expect(mockHandleMember).not.toHaveBeenCalled()
    mockOrdersCfg.enabled = true
    await POST(req(update))
    expect(mockHandleMember).toHaveBeenCalledTimes(1)
  })

  it('whitelisted admins get the public reply for public commands and still reach the admin router with free text', async () => {
    mockIsWhitelisted.mockResolvedValue(true)
    mockParseAdmin.mockRejectedValue(new Error('stop after parse'))
    const errSpy = jest.spyOn(console, 'error').mockImplementation(() => undefined)
    await POST(req(text('/start')))
    expect(mockHandlePublic).toHaveBeenCalledTimes(1)
    expect(mockParseAdmin).not.toHaveBeenCalled()
    await POST(req(text('list pending news')))
    await new Promise((r) => setTimeout(r, 10))
    expect(mockHandlePublic).toHaveBeenCalledTimes(1)
    expect(mockParseAdmin).toHaveBeenCalledWith('list pending news', '42')
    errSpy.mockRestore()
    mockIsWhitelisted.mockResolvedValue(false)
  })
})
