/**
 * @jest-environment node
 *
 * Draft sends record the human sender (owner or platform admin); auto-sends record none.
 */
jest.mock('server-only', () => ({}))
jest.mock('@/lib/logger', () => ({ logger: { info: jest.fn(), warn: jest.fn(), error: jest.fn() } }))

const markSent = jest.fn(async () => ({}))
jest.mock('@/features/email-crm/pipeline/drafts/draft-service', () => ({
  getEmailDraftService: () => ({
    getDraft: async () => ({ id: 'd-a', draftContent: 'Hello', draftHtml: null }),
    markSent: (...a: unknown[]) => markSent(...(a as [])),
  }),
}))
jest.mock('@/features/email-crm/services/email-thread-service', () => ({
  EmailThreadService: {
    getThread: async () => ({ id: 't-a', ownerUserId: 'user-a', channelId: 'ch-a' }),
    upsertThread: async () => undefined,
  },
}))
const upsertOutboundMessage = jest.fn(async () => ({ id: 'm' }))
jest.mock('@/features/email-crm/services/email-message-service', () => ({
  EmailMessageService: { upsertOutboundMessage: (...a: unknown[]) => upsertOutboundMessage(...(a as [])) },
}))
jest.mock('@/features/email-crm/pipeline/smtp', () => ({
  getEmailSender: () => ({ sendReply: async () => ({ messageId: '<out@a>' }) }),
}))
const memberSmtp = { host: 'smtp.a.test', port: 587, secure: false, auth: { user: 'a', pass: 's' }, from: 'a@x' }
jest.mock('@/features/email-crm/pipeline/imap/config', () => ({
  resolveChannelById: async () => ({ id: 'ch-a', ownerUserId: 'user-a', config: { smtp: memberSmtp } }),
  getPrimaryEmailConfig: () => ({ smtp: { host: 'smtp.platform.test' } }),
}))
jest.mock('@/features/email-crm/lib/host-guard', () => ({ assertMailHostAllowed: async () => undefined }))

import { sendDraftReply } from '@/features/email-crm/services/email-send-orchestrator'

const base = { draftId: 'd-a', toEmail: 'lead@a.test', subject: 'Re', threadId: 't-a', channelId: 'ch-a' }

describe('send orchestrator audit', () => {
  beforeEach(() => {
    markSent.mockClear()
    upsertOutboundMessage.mockClear()
  })

  it('records the admin who sent from a member mailbox', async () => {
    await sendDraftReply({ ...base, wasAutoSent: false, actorUserId: 'adm-1' })
    expect(markSent).toHaveBeenCalledWith('d-a', '<out@a>', false, 'adm-1')
    expect(upsertOutboundMessage).toHaveBeenCalledWith(
      expect.objectContaining({ ownerUserId: 'user-a', channelId: 'ch-a', sentByUserId: 'adm-1' }),
    )
  })

  it('auto-send records no human sender', async () => {
    await sendDraftReply({ ...base, wasAutoSent: true, actorUserId: 'ignored' })
    expect(markSent).toHaveBeenCalledWith('d-a', '<out@a>', true, null)
    expect(upsertOutboundMessage).toHaveBeenCalledWith(expect.objectContaining({ sentByUserId: null }))
  })
})
