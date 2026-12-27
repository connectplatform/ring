jest.mock('server-only', () => ({}))
import { isMissingTableError } from '@/features/crm-campaigns/lib/db-errors'
import { createMemoryCrmCampaignsStore } from '@/features/crm-campaigns/repositories/store'
import { sendQueuedOutreachBatch } from '@/features/crm-campaigns/services/outreach-mailer'

describe('missing-table resilience & batch send state machine', () => {
  it('recognizes Postgres 42P01 error codes and messages', () => {
    expect(isMissingTableError({ code: '42P01' })).toBe(true)
    expect(isMissingTableError(new Error('relation "crm_prospects" does not exist'))).toBe(true)
    expect(isMissingTableError({ cause: { code: '42P01' } })).toBe(true)
    expect(isMissingTableError(new Error('connection refused'))).toBe(false)
  })

  it('sendQueuedOutreachBatch sends only queued rows and skips drafts', async () => {
    const store = createMemoryCrmCampaignsStore()
    const now = '2026-12-26T10:00:00.000Z'
    await store.saveMessage({
      id: 'm_draft',
      channel: 'email',
      direction: 'outbound',
      deliveryMode: 'draft',
      status: 'draft',
      recipientEmail: 'a@example.org',
      subject: 'Draft',
      body: 'Body',
      linklessHtml: true,
      createdBy: 'admin',
      updatedBy: 'admin',
      createdAt: now,
      updatedAt: now,
    })
    await store.saveMessage({
      id: 'm_queued',
      channel: 'email',
      direction: 'outbound',
      deliveryMode: 'draft',
      status: 'queued',
      recipientEmail: 'b@example.org',
      subject: 'Queued',
      body: 'Body',
      linklessHtml: true,
      createdBy: 'admin',
      updatedBy: 'admin',
      createdAt: now,
      updatedAt: now,
    })

    const sentIds: string[] = []
    const res = await sendQueuedOutreachBatch({
      ids: ['m_draft', 'm_queued'],
      actorId: 'admin@ring-platform.org',
      paceMs: 0,
      store,
      sender: async (msg) => {
        sentIds.push(msg.id)
        return {
          messageId: '<sent-1@ring-platform.org>',
          fromEmail: 'info@ring-platform.org',
          channelId: 'ring-platform',
        }
      },
    })

    expect(sentIds).toEqual(['m_queued'])
    expect(res.sent).toBe(1)
    expect(res.skipped).toBe(1)
    expect(res.failed).toBe(0)
    const updated = await store.getMessage('m_queued')
    expect(updated?.status).toBe('sent')
    expect(updated?.messageId).toBe('<sent-1@ring-platform.org>')
  })
})
