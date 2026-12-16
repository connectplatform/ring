/**
 * Storage port for the newsletter module. Default: L1 db() JSONB collections (migration 061).
 * Tests use createMemoryNewsletterStore().
 */
import {
  NEWSLETTER_COLLECTIONS as C,
  type CampaignStatus,
  type NewsletterCampaign,
  type NewsletterDelivery,
  type NewsletterList,
  type NewsletterSubscriber,
  type SubscriberStatus,
} from '../types'

export interface SubscriberQuery {
  status?: SubscriberStatus
  listId?: string
  search?: string
  limit?: number
  offset?: number
}

export interface NewsletterStore {
  getList(id: string): Promise<NewsletterList | null>
  listLists(): Promise<NewsletterList[]>
  saveList(list: NewsletterList): Promise<NewsletterList>
  getSubscriber(id: string): Promise<NewsletterSubscriber | null>
  saveSubscriber(sub: NewsletterSubscriber): Promise<NewsletterSubscriber>
  querySubscribers(q: SubscriberQuery): Promise<NewsletterSubscriber[]>
  getCampaign(id: string): Promise<NewsletterCampaign | null>
  saveCampaign(c: NewsletterCampaign): Promise<NewsletterCampaign>
  listCampaigns(q: { statuses?: CampaignStatus[]; limit?: number }): Promise<NewsletterCampaign[]>
  listDeliveries(campaignId: string): Promise<NewsletterDelivery[]>
  saveDelivery(d: NewsletterDelivery): Promise<NewsletterDelivery>
}

function matchesSubscriber(s: NewsletterSubscriber, q: SubscriberQuery): boolean {
  if (q.status && s.status !== q.status) return false
  if (q.listId && !(s.listIds || []).includes(q.listId)) return false
  if (q.search) {
    const needle = q.search.toLowerCase()
    const hay = [s.email, s.telegramId, s.name, s.id].filter(Boolean).join(' ').toLowerCase()
    if (!hay.includes(needle)) return false
  }
  return true
}

export function createMemoryNewsletterStore(): NewsletterStore & {
  _dump: () => { lists: number; subscribers: number; campaigns: number; deliveries: number }
} {
  const lists = new Map<string, NewsletterList>()
  const subs = new Map<string, NewsletterSubscriber>()
  const camps = new Map<string, NewsletterCampaign>()
  const dels = new Map<string, NewsletterDelivery>()
  const clone = <T>(v: T): T => (v == null ? v : JSON.parse(JSON.stringify(v)))
  return {
    getList: async (id) => clone(lists.get(id) ?? null),
    listLists: async () => [...lists.values()].map(clone),
    saveList: async (l) => (lists.set(l.id, clone(l)), clone(l)),
    getSubscriber: async (id) => clone(subs.get(id) ?? null),
    saveSubscriber: async (s) => (subs.set(s.id, clone(s)), clone(s)),
    querySubscribers: async (q) => {
      const all = [...subs.values()].filter((s) => matchesSubscriber(s, q))
      const off = q.offset ?? 0
      return all.slice(off, off + (q.limit ?? 1000)).map(clone)
    },
    getCampaign: async (id) => clone(camps.get(id) ?? null),
    saveCampaign: async (c) => (camps.set(c.id, clone(c)), clone(c)),
    listCampaigns: async (q) =>
      [...camps.values()]
        .filter((c) => !q.statuses || q.statuses.includes(c.status))
        .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)))
        .slice(0, q.limit ?? 100)
        .map(clone),
    listDeliveries: async (campaignId) => [...dels.values()].filter((d) => d.campaignId === campaignId).map(clone),
    saveDelivery: async (d) => (dels.set(d.id, clone(d)), clone(d)),
    _dump: () => ({ lists: lists.size, subscribers: subs.size, campaigns: camps.size, deliveries: dels.size }),
  }
}

/** db()-backed store. Lazy import keeps unit tests free of the DB layer. */
export function createDbNewsletterStore(): NewsletterStore {
  const getDb = async () => (await import('@/lib/database')).db()

  async function read<T>(collection: string, id: string): Promise<T | null> {
    const res = await (await getDb()).readDoc<Record<string, unknown>>(collection, id)
    if (!res.success) throw res.error ?? new Error('read ' + collection + ' failed')
    if (!res.data) return null
    return { ...(res.data as object), id } as T
  }

  async function upsert<T extends { id: string }>(collection: string, doc: T): Promise<T> {
    const d = await getDb()
    const { id, ...data } = doc as T & Record<string, unknown>
    const existing = await d.readDoc(collection, id)
    if (!existing.success) throw existing.error ?? new Error('read ' + collection + ' failed')
    const res = existing.data
      ? await d.updateDoc(collection, id, data, { merge: false })
      : await d.createDoc(collection, data, { id })
    if (!res.success) throw res.error ?? new Error('write ' + collection + ' failed')
    return doc
  }

  async function find<T>(
    collection: string,
    filters: Array<{ field: string; operator: string; value: unknown }>,
    limit = 5000,
    offset = 0,
  ): Promise<T[]> {
    const res = await (await getDb()).findDocs<Record<string, unknown>>(collection, filters, { limit, offset })
    if (!res.success) throw res.error ?? new Error('query ' + collection + ' failed')
    return (res.data ?? []) as unknown as T[]
  }

  return {
    getList: (id) => read<NewsletterList>(C.lists, id),
    listLists: () => find<NewsletterList>(C.lists, [], 500),
    saveList: (l) => upsert(C.lists, l),
    getSubscriber: (id) => read<NewsletterSubscriber>(C.subscribers, id),
    saveSubscriber: (s) => upsert(C.subscribers, s),
    querySubscribers: async (q) => {
      const filters = q.status ? [{ field: 'status', operator: '==', value: q.status }] : []
      // listIds / search are filtered in code (JSONB array filters differ per adapter).
      const rows = await find<NewsletterSubscriber>(C.subscribers, filters, 20000)
      const all = rows.filter((s) => matchesSubscriber(s, { ...q, status: undefined }))
      const off = q.offset ?? 0
      return all.slice(off, off + (q.limit ?? 20000))
    },
    getCampaign: (id) => read<NewsletterCampaign>(C.campaigns, id),
    saveCampaign: (c) => upsert(C.campaigns, c),
    listCampaigns: async (q) => {
      const rows = await find<NewsletterCampaign>(C.campaigns, [], 1000)
      return rows
        .filter((c) => !q.statuses || q.statuses.includes(c.status))
        .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)))
        .slice(0, q.limit ?? 100)
    },
    listDeliveries: (campaignId) =>
      find<NewsletterDelivery>(C.deliveries, [{ field: 'campaignId', operator: '==', value: campaignId }], 100000),
    saveDelivery: (d) => upsert(C.deliveries, d),
  }
}

let defaultStore: NewsletterStore | null = null
export function getNewsletterStore(): NewsletterStore {
  if (!defaultStore) defaultStore = createDbNewsletterStore()
  return defaultStore
}
