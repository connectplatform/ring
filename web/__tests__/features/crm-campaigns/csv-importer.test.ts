import { createMemoryCrmCampaignsStore } from '@/features/crm-campaigns/repositories/store'
import {
  importProspectsRows,
  parseCsvText,
} from '@/features/crm-campaigns/services/csv-importer'

const FIXTURE_OUTREACH_CSV = `rank,organization,channel,contact_email,contact_or_inquiry_url,status,batch,updated_at,notes
1,Digital Public Goods Alliance,email,hello@digitalpublicgoods.net,https://www.digitalpublicgoods.net/,sent,email-batch-1,2026-12-21 12:24,v3-civic
2,NLnet Foundation,email,nlnet@nlnet.nl,https://nlnet.nl/contact/,sent,email-batch-1,2026-12-21 12:24,v3-civic
6,Code for All,form,,https://codeforall.org/contact,submitted,form-batch-1,2026-12-21 13:00,submitted via form
7,Civic Tech Field Guide,form,,https://civictech.guide/contact/,pending,form-batch-2,2026-12-21 13:05,queued for form
8,Manual Civic Partner,manual,,https://partner.example.org/about,skipped,manual-batch-1,2026-12-21 13:10,out of scope
9,Open Knowledge Foundation,email,info@okfn.org,https://okfn.org/contact/,pending,email-batch-2,2026-12-21 13:15,pending email
10,Duplicate Email Org,email,HELLO@digitalpublicgoods.net,https://dup.example.org/,pending,email-batch-2,2026-12-21 13:20,same email should merge
`.trim()

const FIXTURE_DOMAIN_SELLER_CSV = `domain,rank,company,current_domain,recipient_email,sender_email,offer_bin_usd,status,sent_at_kyiv,message_id,reply_at_kyiv,reply_summary,offer_amount_usd,next_step,notes
connect.software,1,Connect Software Inc.,connectsoftware.io,support@connectsoftware.io,info@connect.software,20000,sent,2026-12-21 17:19,<msg1@connect.software>,,,,wait for reply,Wave 1
`.trim()

describe('csv-importer', () => {
  it('supports dry-run, handles rows without email, merges duplicates, and is idempotent on re-import', async () => {
    const store = createMemoryCrmCampaignsStore()
    const rows = parseCsvText(FIXTURE_OUTREACH_CSV)
    expect(rows).toHaveLength(7)

    // 1) Dry run writes nothing
    const dry = await importProspectsRows({
      rows,
      poolId: 'cpool_top100',
      poolSlug: 'global-adoption-top100',
      ownerUserId: 'admin-1',
      actorId: 'admin@ring-platform.org',
      dryRun: true,
      store,
    })
    expect(dry.dryRun).toBe(true)
    expect(dry.totalRows).toBe(7)
    expect(dry.toCreate).toBe(6)
    expect(dry.duplicatesMerged).toBe(1)
    expect(dry.missingEmailCount).toBe(3)
    expect(dry.messagesLogged).toBe(3)
    expect(store._dump()).toEqual({ pools: 0, prospects: 0, messages: 0 })

    // 2) Real import writes 6 prospects + 3 logged messages
    const first = await importProspectsRows({
      rows,
      poolId: 'cpool_top100',
      poolSlug: 'global-adoption-top100',
      ownerUserId: 'admin-1',
      actorId: 'admin@ring-platform.org',
      dryRun: false,
      store,
    })
    expect(first.toCreate).toBe(6)
    expect(first.duplicatesMerged).toBe(1)
    expect(first.messagesLogged).toBe(3)
    expect(store._dump()).toEqual({ pools: 1, prospects: 6, messages: 3 })

    // Verify status mapping on form & manual rows without email
    const { items } = await store.listProspects({ poolId: 'cpool_top100' })
    const codeForAll = items.find((p) => p.organization === 'Code for All')
    expect(codeForAll?.email).toBeUndefined()
    expect(codeForAll?.status).toBe('contacted')
    const manualRow = items.find((p) => p.organization === 'Manual Civic Partner')
    expect(manualRow?.status).toBe('skipped')

    // 3) Re-import is completely idempotent (0 new prospects, 0 new messages)
    const second = await importProspectsRows({
      rows,
      poolId: 'cpool_top100',
      poolSlug: 'global-adoption-top100',
      ownerUserId: 'admin-1',
      actorId: 'admin@ring-platform.org',
      dryRun: false,
      store,
    })
    expect(second.toCreate).toBe(0)
    expect(second.messagesLogged).toBe(0)
    expect(store._dump()).toEqual({ pools: 1, prospects: 6, messages: 3 })
  })

  it('imports domain-seller outreach-tracker.csv schema with message_id', async () => {
    const store = createMemoryCrmCampaignsStore()
    const rows = parseCsvText(FIXTURE_DOMAIN_SELLER_CSV)
    const report = await importProspectsRows({
      rows,
      poolId: 'cpool_connect',
      poolSlug: 'connect-software',
      ownerUserId: 'admin-1',
      actorId: 'admin@ring-platform.org',
      store,
    })
    expect(report.toCreate).toBe(1)
    expect(report.messagesLogged).toBe(1)
    const msg = await store.findMessageByMessageId('<msg1@connect.software>')
    expect(msg).not.toBeNull()
    expect(msg?.recipientEmail).toBe('support@connectsoftware.io')
  })
})
