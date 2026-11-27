/**
 * @jest-environment node
 *
 * Platform admins may send from a member mailbox (draft send + task reply). The
 * reply still leaves from the thread's own mailbox and the actor id is recorded.
 * Members still cannot touch each other's drafts.
 */
jest.mock('server-only', () => ({}))
jest.mock('next/server', () => ({
  NextResponse: {
    json: (body: unknown, init?: { status?: number }) => ({ status: init?.status ?? 200, body }),
  },
  connection: async () => {},
}))

const requireCrmScope = jest.fn()
jest.mock('@/features/email-crm/lib/admin-auth', () => ({
  requireCrmScope: () => requireCrmScope(),
}))

const threads: Record<string, Record<string, unknown>> = {
  't-a': { id: 't-a', ownerUserId: 'user-a', channelId: 'ch-a', subject: 'Hi A', fromEmail: 'lead@a.test' },
}
const upsertThread = jest.fn(async () => undefined)
jest.mock('@/features/email-crm/services/email-thread-service', () => ({
  EmailThreadService: {
    getThread: async (id: string) => threads[id] ?? null,
    upsertThread: (...a: unknown[]) => upsertThread(...(a as [])),
  },
}))
const upsertOutboundMessage = jest.fn(async () => ({ id: 'm' }))
jest.mock('@/features/email-crm/services/email-message-service', () => ({
  EmailMessageService: { upsertOutboundMessage: (...a: unknown[]) => upsertOutboundMessage(...(a as [])) },
}))
const drafts: Record<string, Record<string, unknown>> = {
  'd-a': { id: 'd-a', threadId: 't-a', ownerUserId: 'user-a', channelId: 'ch-a', messageId: '<in@a>', draftContent: 'Hello' },
}
jest.mock('@/features/email-crm/pipeline/drafts/draft-service', () => ({
  getEmailDraftService: () => ({ getDraft: async (id: string) => drafts[id] ?? null }),
}))
const tasks: Record<string, Record<string, unknown>> = {
  'k-a': { id: 'k-a', threadId: 't-a', ownerUserId: 'user-a', channelId: 'ch-a', title: 'Follow up' },
}
jest.mock('@/features/email-crm/pipeline/crm/task-service', () => ({
  getEmailTaskService: () => ({ getTask: async (id: string) => tasks[id] ?? null }),
}))
jest.mock('@/features/email-crm/services/crm-channel-service', () => ({
  ChannelInputError: class ChannelInputError extends Error {},
}))
const sendDraftReply = jest.fn(async () => ({ messageId: '<out@a>' }))
const resolveReplySmtp = jest.fn(async () => ({ host: 'smtp.a.test' }))
jest.mock('@/features/email-crm/services/email-send-orchestrator', () => ({
  sendDraftReply: (...a: unknown[]) => sendDraftReply(...(a as [])),
  resolveReplySmtp: (...a: unknown[]) => resolveReplySmtp(...(a as [])),
}))
const sendReply = jest.fn(async () => ({ messageId: '<op@a>' }))
jest.mock('@/features/email-crm/pipeline/smtp', () => ({ getEmailSender: () => ({ sendReply }) }))

import { POST as draftSend } from '@/app/api/admin/email/drafts/[id]/send/route'
import { POST as taskReply } from '@/app/api/admin/email/tasks/[id]/reply/route'

type Res = { status: number; body: any }
const ctx = (id: string) => ({ params: Promise.resolve({ id }) })
const req = (body: unknown = {}) => ({ json: async () => body }) as any

const admin = { session: { user: { id: 'adm-1' } }, scope: { kind: 'platform' }, isPlatformAdmin: true }
const memberB = {
  session: { user: { id: 'user-b' } },
  scope: { kind: 'owner', ownerUserId: 'user-b' },
  isPlatformAdmin: false,
}

describe('platform admin sends from a member mailbox', () => {
  beforeEach(() => {
    sendDraftReply.mockClear()
    resolveReplySmtp.mockClear()
    upsertOutboundMessage.mockClear()
  })

  it('draft send: allowed, via the thread channel, actor recorded', async () => {
    requireCrmScope.mockResolvedValue(admin)
    const res = (await draftSend(req(), ctx('d-a') as any)) as unknown as Res
    expect(res.status).toBe(200)
    expect(res.body.success).toBe(true)
    expect(sendDraftReply).toHaveBeenCalledWith(
      expect.objectContaining({ draftId: 'd-a', channelId: 'ch-a', actorUserId: 'adm-1', wasAutoSent: false }),
    )
  })

  it('task reply: allowed, thread mailbox only (requested channel ignored), actor recorded', async () => {
    requireCrmScope.mockResolvedValue(admin)
    const res = (await taskReply(req({ text: 'Thanks', channelId: 'primary' }), ctx('k-a') as any)) as unknown as Res
    expect(res.status).toBe(200)
    expect(resolveReplySmtp).toHaveBeenCalledWith(threads['t-a'], 'ch-a')
    expect(upsertOutboundMessage).toHaveBeenCalledWith(
      expect.objectContaining({ ownerUserId: 'user-a', channelId: 'ch-a', sentByUserId: 'adm-1' }),
    )
  })

  it('another member still gets 404 and nothing is sent', async () => {
    requireCrmScope.mockResolvedValue(memberB)
    const a = (await draftSend(req(), ctx('d-a') as any)) as unknown as Res
    const b = (await taskReply(req({ text: 'x' }), ctx('k-a') as any)) as unknown as Res
    expect(a.status).toBe(404)
    expect(b.status).toBe(404)
    expect(sendDraftReply).not.toHaveBeenCalled()
    expect(resolveReplySmtp).not.toHaveBeenCalled()
  })
})
