import { createMemoryCrmCampaignsStore } from '@/features/crm-campaigns/repositories/store'
import { attributeInboundEmail } from '@/features/crm-campaigns/services/reply-attribution'

describe('reply-attribution', () => {
  async function seedStore() {
    const store = createMemoryCrmCampaignsStore()
    const now = '2026-12-26T10:00:00.000Z'
    await store.saveProspect({
      id: 'cpro_nlnet',
      kind: 'entity',
      status: 'contacted',
      poolIds: ['cpool_1'],
      stageByPool: { cpool_1: 'contacted' },
      ownerUserId: 'admin',
      name: 'NLnet Foundation',
      organization: 'NLnet Foundation',
      email: 'nlnet@nlnet.nl',
      altEmails: ['grants@nlnet.nl'],
      domain: 'nlnet.nl',
      tags: [],
      totalMessages: 1,
      createdAt: now,
      updatedAt: now,
    })
    await store.saveProspect({
      id: 'cpro_freemail',
      kind: 'person',
      status: 'contacted',
      poolIds: ['cpool_1'],
      stageByPool: { cpool_1: 'contacted' },
      ownerUserId: 'admin',
      name: 'Gmail Person',
      organization: 'Independent',
      email: 'alice@gmail.com',
      altEmails: [],
      domain: 'gmail.com',
      tags: [],
      totalMessages: 1,
      createdAt: now,
      updatedAt: now,
    })
    await store.saveMessage({
      id: 'cmsg_out_1',
      prospectId: 'cpro_nlnet',
      poolId: 'cpool_1',
      campaignTag: 'top100',
      domain: 'nlnet.nl',
      channel: 'email',
      direction: 'outbound',
      deliveryMode: 'smtp_sent',
      status: 'sent',
      recipientEmail: 'nlnet@nlnet.nl',
      company: 'NLnet Foundation',
      subject: 'Ring Platform civic outreach',
      body: 'Hello NLnet',
      linklessHtml: true,
      messageId: '<out-123@ring-platform.org>',
      createdBy: 'admin',
      updatedBy: 'admin',
      createdAt: now,
      updatedAt: now,
    })
    return store
  }

  it('matches reply by In-Reply-To header and updates prospect + outbound message', async () => {
    const store = await seedStore()
    const res = await attributeInboundEmail(
      {
        fromEmail: 'someone@external.org',
        subject: 'Re: Ring Platform civic outreach',
        bodyText: 'Thanks, happy to talk.',
        inReplyTo: '<out-123@ring-platform.org>',
      },
      store
    )
    expect(res.matched).toBe(true)
    expect(res.matchedBy).toBe('header')
    expect(res.kind).toBe('reply')
    const p = await store.getProspect('cpro_nlnet')
    expect(p?.status).toBe('replied')
    expect(p?.stageByPool.cpool_1).toBe('replied')
    const orig = await store.getMessage('cmsg_out_1')
    expect(orig?.status).toBe('replied')
  })

  it('matches reply by exact altEmail', async () => {
    const store = await seedStore()
    const res = await attributeInboundEmail(
      {
        fromEmail: 'grants@nlnet.nl',
        subject: 'Follow-up',
        bodyText: 'Please submit before Jan 3.',
      },
      store
    )
    expect(res.matched).toBe(true)
    expect(res.matchedBy).toBe('email')
    expect(res.prospectId).toBe('cpro_nlnet')
  })

  it('matches reply by corporate domain but excludes freemail domains', async () => {
    const store = await seedStore()
    const corp = await attributeInboundEmail(
      {
        fromEmail: 'director@nlnet.nl',
        subject: 'Hello',
        bodyText: 'Forwarding to grants.',
      },
      store
    )
    expect(corp.matched).toBe(true)
    expect(corp.matchedBy).toBe('domain')

    const free = await attributeInboundEmail(
      {
        fromEmail: 'stranger@gmail.com',
        subject: 'Random',
        bodyText: 'Not related.',
      },
      store
    )
    expect(free.matched).toBe(false)
  })

  it('detects DSN bounce and marks prospect bounced + message bounced', async () => {
    const store = await seedStore()
    const res = await attributeInboundEmail(
      {
        fromEmail: 'mailer-daemon@mail.ring-platform.org',
        subject: 'Delivery Status Notification (Failure)',
        bodyText: '550 5.1.1 User unknown: nlnet@nlnet.nl',
      },
      store
    )
    expect(res.matched).toBe(true)
    expect(res.kind).toBe('bounce')
    const p = await store.getProspect('cpro_nlnet')
    expect(p?.bounced).toBe(true)
    const orig = await store.getMessage('cmsg_out_1')
    expect(orig?.status).toBe('bounced')
  })
})
