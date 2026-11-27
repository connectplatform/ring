/**
 * @jest-environment node
 *
 * Member auto-send: per-mailbox opt-in + the same safety rules + a per-member
 * daily cap (EMAIL_CRM_MEMBER_AUTO_SEND_DAILY_CAP), counted per owner per day.
 * Platform drafts keep the platform cap.
 */
jest.mock('server-only', () => ({}))
jest.mock('@/features/email-crm/repositories/jsonb-draft-repository', () => ({ JsonbDraftRepository: class {} }))

import {
  DEFAULT_MEMBER_AUTO_SEND_DAILY_CAP,
  EmailDraftService,
  InMemoryDraftRepository,
  memberAutoSendDailyCap,
} from '@/features/email-crm/pipeline/drafts/draft-service'

const generation = {
  draftContent: 'Hello',
  confidenceScore: 0.97,
  modelUsed: 'test-model',
  reasoning: null,
  toolsUsed: [],
} as any

const safeContext = (ownerUserId: string | null, optIn?: boolean) => ({
  intent: 'general_inquiry',
  priority: 'normal',
  isNewContact: false,
  securityPassed: true,
  ownerUserId,
  channelId: ownerUserId ? `ch-${ownerUserId}` : null,
  memberAutoSendOptIn: optIn,
})

async function autoSend(service: EmailDraftService, repo: InMemoryDraftRepository, ownerUserId: string | null, optIn?: boolean) {
  const res = await service.createFromGeneration(`m-${Math.random()}`, 't', generation, safeContext(ownerUserId, optIn))
  if (res.shouldAutoSend) {
    await repo.update(res.draft.id, { status: 'auto_sent' })
    await repo.markSent(res.draft.id, `<out-${res.draft.id}>`)
  }
  return res
}

describe('member auto-send daily cap', () => {
  const saved = process.env.EMAIL_CRM_MEMBER_AUTO_SEND_DAILY_CAP
  afterEach(() => {
    if (saved === undefined) delete process.env.EMAIL_CRM_MEMBER_AUTO_SEND_DAILY_CAP
    else process.env.EMAIL_CRM_MEMBER_AUTO_SEND_DAILY_CAP = saved
  })

  it('parses the env cap with a sensible default', () => {
    expect(DEFAULT_MEMBER_AUTO_SEND_DAILY_CAP).toBe(20)
    expect(memberAutoSendDailyCap({} as NodeJS.ProcessEnv)).toBe(20)
    expect(memberAutoSendDailyCap({ EMAIL_CRM_MEMBER_AUTO_SEND_DAILY_CAP: '5' } as any)).toBe(5)
    expect(memberAutoSendDailyCap({ EMAIL_CRM_MEMBER_AUTO_SEND_DAILY_CAP: '0' } as any)).toBe(0)
    expect(memberAutoSendDailyCap({ EMAIL_CRM_MEMBER_AUTO_SEND_DAILY_CAP: 'abc' } as any)).toBe(20)
    expect(memberAutoSendDailyCap({ EMAIL_CRM_MEMBER_AUTO_SEND_DAILY_CAP: '-3' } as any)).toBe(20)
  })

  it('needs the per-mailbox opt-in', async () => {
    const repo = new InMemoryDraftRepository()
    const service = new EmailDraftService(repo)
    expect((await autoSend(service, repo, 'user-a', false)).shouldAutoSend).toBe(false)
    expect((await autoSend(service, repo, 'user-a', true)).shouldAutoSend).toBe(true)
  })

  it('still applies the safety rules to opted-in members', async () => {
    const repo = new InMemoryDraftRepository()
    const service = new EmailDraftService(repo)
    const res = await service.createFromGeneration('m', 't', generation, {
      ...safeContext('user-a', true),
      intent: 'complaint',
    })
    expect(res.shouldAutoSend).toBe(false)
  })

  it('caps per owner per day; other owners and the platform are unaffected', async () => {
    process.env.EMAIL_CRM_MEMBER_AUTO_SEND_DAILY_CAP = '2'
    const repo = new InMemoryDraftRepository()
    const service = new EmailDraftService(repo, { maxDailyAutoSends: 50 })
    expect((await autoSend(service, repo, 'user-a', true)).shouldAutoSend).toBe(true)
    expect((await autoSend(service, repo, 'user-a', true)).shouldAutoSend).toBe(true)
    const third = await autoSend(service, repo, 'user-a', true)
    expect(third.shouldAutoSend).toBe(false)
    expect(third.warnings.join(' ')).toContain('Daily auto-send limit (2)')
    expect((await autoSend(service, repo, 'user-b', true)).shouldAutoSend).toBe(true)
    for (let i = 0; i < 3; i++) {
      expect((await autoSend(service, repo, null)).shouldAutoSend).toBe(true)
    }
  })

  it('cap 0 turns member auto-send off', async () => {
    process.env.EMAIL_CRM_MEMBER_AUTO_SEND_DAILY_CAP = '0'
    const repo = new InMemoryDraftRepository()
    const service = new EmailDraftService(repo)
    expect((await autoSend(service, repo, 'user-a', true)).shouldAutoSend).toBe(false)
  })
})
