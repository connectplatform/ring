/**
 * @jest-environment node
 *
 * Member mailbox processing: every billed AI step is charged to the owner, and
 * running out of credits pauses AI for the channel (mail is still stored).
 */
jest.mock('server-only', () => ({}))
jest.mock('@/lib/logger', () => ({ logger: { info: jest.fn(), warn: jest.fn(), error: jest.fn(), debug: jest.fn() } }))

const parsed = {
  messageId: '<in-1@lead.test>',
  subject: 'Question about pricing',
  from: { email: 'lead@lead.test', name: 'Lead' },
  bodyText: 'Hi, how much?',
  bodyTextClean: 'Hi, how much?',
  bodyHtml: null,
  attachments: [],
  hasAttachments: false,
  rawHeaders: {},
  references: [],
  inReplyTo: null,
  externalThreadId: null,
  isReply: false,
  date: new Date('2026-11-16T10:00:00Z'),
}
const llm = (op: string) => ({ tokens: { input: 100, output: 50 }, model: `m-${op}`, llmCalled: true })

jest.mock('@/features/email-crm/pipeline/imap', () => ({
  getImapListener: () => ({ on: jest.fn(), isConnected: () => false }),
  ImapListener: class {},
}))
jest.mock('@/features/email-crm/pipeline/imap/config', () => ({
  loadAllCrmChannels: async () => [],
  resolveChannelById: async () => null,
}))
jest.mock('@/features/email-crm/pipeline/parser', () => ({
  getEmailParser: () => ({ parseFromEvent: async () => parsed }),
  EmailParser: class {},
}))
const checkInbound = jest.fn()
jest.mock('@/features/email-crm/pipeline/security', () => ({
  getSecurityPipeline: () => ({ checkInbound: (...a: unknown[]) => checkInbound(...a) }),
  SecurityPipeline: class {},
}))
const classify = jest.fn()
const analyze = jest.fn()
const generate = jest.fn()
let usageSeq = 0
const recordUsage = jest.fn(async (r: Record<string, unknown>) => ({ ...r, costUsd: 0.001, id: `u${++usageSeq}` }))
jest.mock('@/features/email-crm/pipeline/ai', () => ({
  getIntentClassifier: () => ({ classify: (...a: unknown[]) => classify(...a) }),
  getSentimentAnalyzer: () => ({
    analyze: (...a: unknown[]) => analyze(...a),
    getPriorityFromSentiment: () => 'normal',
  }),
  getContextBuilder: () => ({ buildContext: async () => ({ guidance: { priorityLevel: 'normal' } }) }),
  getResponseGenerator: () => ({ generate: (...a: unknown[]) => generate(...a) }),
  getCostTracker: () => ({ setPersistenceCallback: jest.fn(), recordUsage: (r: any) => recordUsage(r) }),
}))
jest.mock('@/features/email-crm/pipeline/ai/crm-ops-router', () => ({
  routeCrmOps: () => ({ tasks: [], skipDraft: false, routeFlag: null, draftGuidance: undefined }),
}))
jest.mock('@/features/email-crm/lib/unsubscribe-allow-hosts', () => ({ getConfiguredUnsubscribeAllowHosts: () => [] }))
jest.mock('@/features/email-crm/lib/unsubscribe-rfc8058', () => ({
  isRfc8058PostComplete: () => true,
  isUnsubscribeUrlAllowlisted: () => false,
  postRfc8058Unsubscribe: jest.fn(),
}))
jest.mock('@/features/email-crm/pipeline/crm', () => ({
  getEmailContactService: () => ({
    getOrCreateContact: async () => ({ id: 'c1', type: 'lead', totalInteractions: 3, sentimentHistory: [] }),
    recordSentiment: async () => undefined,
  }),
  getEmailTaskService: () => ({ autoCreateTasks: async () => [], createTask: jest.fn() }),
}))
const createFromGeneration = jest.fn(async () => ({
  draft: { id: 'd1' },
  shouldAutoSend: false,
  requiresReview: true,
  warnings: [],
}))
jest.mock('@/features/email-crm/pipeline/drafts', () => ({
  getEmailDraftService: () => ({ createFromGeneration: (...a: unknown[]) => createFromGeneration(...(a as [])) }),
}))
const upsertInboundMessage = jest.fn(async () => ({ id: 'm1' }))
jest.mock('@/features/email-crm/services/email-message-service', () => ({
  EmailMessageService: {
    exists: async () => false,
    upsertInboundMessage: (...a: unknown[]) => upsertInboundMessage(...(a as [])),
  },
}))
jest.mock('@/features/email-crm/services/email-thread-service', () => ({
  EmailThreadService: { upsertThread: async () => undefined, getThread: async () => null },
}))
jest.mock('@/features/email-crm/services/email-api-usage-service', () => ({ EmailApiUsageService: { save: jest.fn() } }))
const sendDraftReply = jest.fn(async () => ({ messageId: '<out@a>' }))
jest.mock('@/features/email-crm/services/email-send-orchestrator', () => ({
  sendDraftReply: (...a: unknown[]) => sendDraftReply(...(a as [])),
}))
jest.mock('@/features/email-crm/pipeline/wire-email-notifications', () => ({ wireEmailNotifications: jest.fn() }))
jest.mock('@/features/email-crm/pipeline/metrics', () => ({
  emailCrmMetrics: { sanitizerRiskSpike: jest.fn(), processed: jest.fn(), prePersistFailure: jest.fn(), willRetry: jest.fn() },
}))

const canAffordCrmAi = jest.fn()
const billCrmAiUsage = jest.fn()
jest.mock('@/features/email-crm/services/crm-billing', () => ({
  canAffordCrmAi: (...a: unknown[]) => canAffordCrmAi(...a),
  billCrmAiUsage: (...a: unknown[]) => billCrmAiUsage(...a),
}))
const patchStatus = jest.fn(async () => undefined)
jest.mock('@/features/email-crm/services/crm-channel-service', () => ({
  CrmChannelService: { patchStatus: (...a: unknown[]) => patchStatus(...(a as [])) },
}))
const notifyCrmBillingPaused = jest.fn(async () => undefined)
jest.mock('@/features/email-crm/services/crm-notify', () => ({
  notifyCrmBillingPaused: (...a: unknown[]) => notifyCrmBillingPaused(...(a as [])),
}))

import { EmailProcessor } from '@/features/email-crm/pipeline/email-processor'

function memberChannel(overrides: Record<string, unknown> = {}) {
  return {
    id: 'ch-a',
    name: 'A inbox',
    flow: 'standard',
    ownerUserId: 'user-a',
    billingPaused: false,
    ai: { autoDraft: true, autoSend: false },
    config: { host: 'imap.a.test', port: 993, smtp: {} },
    ...overrides,
  } as any
}
const event = { uid: 0, messageId: parsed.messageId, from: parsed.from.email, subject: parsed.subject, channelId: 'ch-a', channelName: 'A inbox', flow: 'standard' } as any

async function run(channel: any) {
  const p = new EmailProcessor()
  await (p as any).handleEmail(event, { skipMarkSeen: true, channel })
  return p
}

describe('EmailProcessor member billing', () => {
  beforeEach(() => {
    jest.clearAllMocks()
    checkInbound.mockResolvedValue({ blocked: false, riskLevel: 'low', totalRiskScore: 0, classification: llm('inj') })
    classify.mockResolvedValue({ intent: 'general_inquiry', confidence: 0.9, ...llm('intent') })
    analyze.mockResolvedValue({ sentiment: 'neutral', score: 0, urgency: 'normal', customerSatisfaction: 'neutral', ...llm('sent') })
    generate.mockResolvedValue({
      draftContent: 'Hello',
      confidenceScore: 0.8,
      modelUsed: 'm-gen',
      tokens: { input: 200, output: 100, cacheRead: 0, cacheWrite: 0 },
      llmCalled: true,
      securityCheck: { passed: true },
    })
  })

  it('charges the owner for each billed AI step, idempotent per message', async () => {
    canAffordCrmAi.mockResolvedValue(true)
    billCrmAiUsage.mockResolvedValue({ ok: true, charged: '0.01' })
    await run(memberChannel())
    const ops = billCrmAiUsage.mock.calls.map((c) => c[0].operation)
    expect(ops).toEqual([
      'injection_classification',
      'intent_classification',
      'sentiment_analysis',
      'response_generation',
    ])
    for (const [arg] of billCrmAiUsage.mock.calls) {
      expect(arg).toMatchObject({ ownerUserId: 'user-a', channelId: 'ch-a', messageKey: `ch-a:${parsed.messageId}` })
    }
    expect(createFromGeneration).toHaveBeenCalled()
    expect(patchStatus).not.toHaveBeenCalledWith('ch-a', expect.objectContaining({ billingPaused: true }))
  })

  it('pauses AI when a charge fails for insufficient credits, but still stores the mail', async () => {
    canAffordCrmAi.mockResolvedValue(true)
    billCrmAiUsage.mockResolvedValueOnce({ ok: false, reason: 'insufficient_credit' })
    const channel = memberChannel()
    await run(channel)
    // Only the injection step was charged; later AI steps are skipped.
    expect(billCrmAiUsage).toHaveBeenCalledTimes(1)
    expect(classify).not.toHaveBeenCalled()
    expect(generate).not.toHaveBeenCalled()
    expect(createFromGeneration).not.toHaveBeenCalled()
    expect(upsertInboundMessage).toHaveBeenCalled()
    expect(channel.billingPaused).toBe(true)
    expect(patchStatus).toHaveBeenCalledWith('ch-a', expect.objectContaining({ billingPaused: true }))
    expect(notifyCrmBillingPaused).toHaveBeenCalledWith(expect.objectContaining({ ownerUserId: 'user-a', channelId: 'ch-a' }))
  })

  it('unfunded owner: pauses up front, skips the paid classifier, no charges', async () => {
    canAffordCrmAi.mockResolvedValue(false)
    await run(memberChannel())
    expect(checkInbound).toHaveBeenCalledWith(expect.anything(), { skipClassifier: true })
    expect(patchStatus).toHaveBeenCalledWith('ch-a', expect.objectContaining({ billingPaused: true }))
    expect(classify).not.toHaveBeenCalled()
    expect(generate).not.toHaveBeenCalled()
    expect(upsertInboundMessage).toHaveBeenCalled()
  })

  it('resumes a paused channel after a top-up', async () => {
    canAffordCrmAi.mockResolvedValue(true)
    billCrmAiUsage.mockResolvedValue({ ok: true, charged: '0.01' })
    const channel = memberChannel({ billingPaused: true })
    await run(channel)
    expect(channel.billingPaused).toBe(false)
    expect(patchStatus).toHaveBeenCalledWith('ch-a', { billingPaused: false, billingPausedAt: null })
    expect(generate).toHaveBeenCalled()
    expect(notifyCrmBillingPaused).not.toHaveBeenCalled()
  })
})

describe('EmailProcessor member auto-send vs platform switch', () => {
  const saved = process.env.EMAIL_AUTO_SEND_ENABLED
  beforeEach(() => {
    jest.clearAllMocks()
    delete process.env.EMAIL_AUTO_SEND_ENABLED
    checkInbound.mockResolvedValue({ blocked: false, riskLevel: 'low', totalRiskScore: 0 })
    classify.mockResolvedValue({ intent: 'general_inquiry', confidence: 0.95, tokens: { input: 0, output: 0 } })
    analyze.mockResolvedValue({ sentiment: 'positive', score: 1, urgency: 'normal', customerSatisfaction: 'satisfied', tokens: { input: 0, output: 0 } })
    generate.mockResolvedValue({
      draftContent: 'Hello',
      confidenceScore: 0.97,
      modelUsed: 'm-gen',
      tokens: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
      securityCheck: { passed: true },
    })
    createFromGeneration.mockResolvedValue({ draft: { id: 'd1' }, shouldAutoSend: true, requiresReview: false, warnings: [] })
    canAffordCrmAi.mockResolvedValue(true)
    billCrmAiUsage.mockResolvedValue({ ok: true, charged: '0' })
  })
  afterAll(() => {
    if (saved === undefined) delete process.env.EMAIL_AUTO_SEND_ENABLED
    else process.env.EMAIL_AUTO_SEND_ENABLED = saved
  })

  it('member opt-in auto-sends even with EMAIL_AUTO_SEND_ENABLED off', async () => {
    await run(memberChannel({ ai: { autoDraft: true, autoSend: true } }))
    expect(createFromGeneration).toHaveBeenCalledWith(
      parsed.messageId,
      expect.any(String),
      expect.anything(),
      expect.objectContaining({ ownerUserId: 'user-a', memberAutoSendOptIn: true }),
    )
    expect(sendDraftReply).toHaveBeenCalledWith(expect.objectContaining({ draftId: 'd1', wasAutoSent: true }))
  })

  it('member without opt-in never auto-sends', async () => {
    process.env.EMAIL_AUTO_SEND_ENABLED = 'true'
    await run(memberChannel({ ai: { autoDraft: true, autoSend: false } }))
    expect(sendDraftReply).not.toHaveBeenCalled()
  })

  it('platform thread keeps EMAIL_AUTO_SEND_ENABLED', async () => {
    await run(undefined)
    expect(sendDraftReply).not.toHaveBeenCalled()
    process.env.EMAIL_AUTO_SEND_ENABLED = 'true'
    await run(undefined)
    expect(sendDraftReply).toHaveBeenCalledTimes(1)
  })
})
