/**
 * Storage port for Ring L1 CRM Campaign Tracker (Phase A).
 * Default: L1 db() JSONB collections (migration 063) with graceful Postgres 42P01 fallback.
 * Tests use createMemoryCrmCampaignsStore().
 */
import { db } from '@/lib/database'
import {
  CRM_CAMPAIGN_COLLECTIONS as C,
  type CrmProspect,
  type CrmProspectMessage,
  type CrmProspectPool,
  type MessageChannel,
  type MessageStatus,
  type PoolStatus,
  type ProspectKind,
  type ProspectStatus,
} from '../types'
import { isMissingTableError } from '../lib/db-errors'

export interface PoolQuery {
  status?: PoolStatus | 'all'
  campaignTag?: string
  includeDeleted?: boolean
  limit?: number
}

export interface ProspectQuery {
  poolId?: string
  kind?: ProspectKind
  status?: ProspectStatus
  batch?: string
  linkedEntityId?: string
  hasEmail?: boolean
  q?: string
  includeDeleted?: boolean
  limit?: number
  offset?: number
}

export interface MessageQuery {
  prospectId?: string
  poolId?: string
  campaignTag?: string
  status?: MessageStatus
  statuses?: MessageStatus[]
  channel?: MessageChannel
  channelId?: string
  direction?: 'outbound' | 'inbound'
  includeDeleted?: boolean
  limit?: number
  offset?: number
}

export interface CrmCampaignsStore {
  getPool(id: string): Promise<CrmProspectPool | null>
  getPoolBySlug(slug: string): Promise<CrmProspectPool | null>
  listPools(q?: PoolQuery): Promise<CrmProspectPool[]>
  savePool(pool: CrmProspectPool): Promise<CrmProspectPool>

  getProspect(id: string): Promise<CrmProspect | null>
  listProspects(q?: ProspectQuery): Promise<{ items: CrmProspect[]; total: number }>
  saveProspect(prospect: CrmProspect): Promise<CrmProspect>

  getMessage(id: string): Promise<CrmProspectMessage | null>
  findMessageByMessageId(messageId: string): Promise<CrmProspectMessage | null>
  listMessages(q?: MessageQuery): Promise<{ items: CrmProspectMessage[]; total: number }>
  saveMessage(message: CrmProspectMessage): Promise<CrmProspectMessage>
}

function matchesPool(p: CrmProspectPool, q: PoolQuery = {}): boolean {
  if (!q.includeDeleted && p.status === 'deleted') return false
  if (q.status && q.status !== 'all' && p.status !== q.status) return false
  if (q.campaignTag && p.campaignTag !== q.campaignTag) return false
  return true
}

function matchesProspect(p: CrmProspect, q: ProspectQuery = {}): boolean {
  if (!q.includeDeleted && p.status === 'deleted') return false
  if (q.poolId && !(p.poolIds || []).includes(q.poolId)) return false
  if (q.kind && p.kind !== q.kind) return false
  if (q.status && p.status !== q.status) return false
  if (q.batch && p.batch !== q.batch) return false
  if (q.linkedEntityId && p.linkedEntityId !== q.linkedEntityId) return false
  if (q.hasEmail === true && !p.email) return false
  if (q.hasEmail === false && Boolean(p.email)) return false
  if (q.q) {
    const needle = q.q.trim().toLowerCase()
    const hay = [
      p.organization,
      p.name,
      p.email,
      ...(p.altEmails || []),
      p.domain,
      p.website,
      p.contactFormUrl,
      p.country,
      p.focusCategory,
      p.notes,
      ...(p.tags || []),
    ]
      .filter(Boolean)
      .join(' ')
      .toLowerCase()
    if (!hay.includes(needle)) return false
  }
  return true
}

function matchesMessage(m: CrmProspectMessage, q: MessageQuery = {}): boolean {
  if (!q.includeDeleted && m.status === 'deleted') return false
  if (q.prospectId && m.prospectId !== q.prospectId) return false
  if (q.poolId && m.poolId !== q.poolId) return false
  if (q.campaignTag && m.campaignTag !== q.campaignTag) return false
  if (q.status && m.status !== q.status) return false
  if (q.statuses && q.statuses.length > 0 && !q.statuses.includes(m.status)) return false
  if (q.channel && m.channel !== q.channel) return false
  if (q.channelId && m.channelId !== q.channelId) return false
  if (q.direction && m.direction !== q.direction) return false
  return true
}

function normalizeMessageIdHeader(value: string): string {
  return value.trim().replace(/^<|>$/g, '').toLowerCase()
}

export function createMemoryCrmCampaignsStore(): CrmCampaignsStore & {
  _dump: () => { pools: number; prospects: number; messages: number }
} {
  const pools = new Map<string, CrmProspectPool>()
  const prospects = new Map<string, CrmProspect>()
  const messages = new Map<string, CrmProspectMessage>()

  return {
    async getPool(id) {
      return pools.get(id) ?? null
    },
    async getPoolBySlug(slug) {
      for (const p of pools.values()) {
        if (p.slug === slug && p.status !== 'deleted') return p
      }
      return null
    },
    async listPools(q = {}) {
      const items = [...pools.values()]
        .filter((p) => matchesPool(p, q))
        .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
      return q.limit ? items.slice(0, q.limit) : items
    },
    async savePool(pool) {
      pools.set(pool.id, { ...pool })
      return pool
    },

    async getProspect(id) {
      return prospects.get(id) ?? null
    },
    async listProspects(q = {}) {
      const filtered = [...prospects.values()]
        .filter((p) => matchesProspect(p, q))
        .sort((a, b) => {
          const ra = typeof a.rank === 'number' ? a.rank : Number.MAX_SAFE_INTEGER
          const rb = typeof b.rank === 'number' ? b.rank : Number.MAX_SAFE_INTEGER
          if (ra !== rb) return ra - rb
          return b.updatedAt.localeCompare(a.updatedAt)
        })
      const total = filtered.length
      const offset = Math.max(0, q.offset ?? 0)
      const limit = q.limit && q.limit > 0 ? q.limit : 200
      return { items: filtered.slice(offset, offset + limit), total }
    },
    async saveProspect(prospect) {
      prospects.set(prospect.id, { ...prospect })
      return prospect
    },

    async getMessage(id) {
      return messages.get(id) ?? null
    },
    async findMessageByMessageId(messageId) {
      const target = normalizeMessageIdHeader(messageId)
      if (!target) return null
      for (const m of messages.values()) {
        if (m.status === 'deleted') continue
        if (m.messageId && normalizeMessageIdHeader(m.messageId) === target) return m
      }
      return null
    },
    async listMessages(q = {}) {
      const filtered = [...messages.values()]
        .filter((m) => matchesMessage(m, q))
        .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
      const total = filtered.length
      const offset = Math.max(0, q.offset ?? 0)
      const limit = q.limit && q.limit > 0 ? q.limit : 200
      return { items: filtered.slice(offset, offset + limit), total }
    },
    async saveMessage(message) {
      messages.set(message.id, { ...message })
      return message
    },

    _dump: () => ({
      pools: pools.size,
      prospects: prospects.size,
      messages: messages.size,
    }),
  }
}

async function safeReadDoc<T extends Record<string, unknown>>(
  collection: string,
  id: string
): Promise<(T & { id: string }) | null> {
  try {
    const res = await db().readDoc<T>(collection, id)
    if (!res.success) {
      if (isMissingTableError(res.error)) return null
      throw res.error || new Error('Failed to read ' + collection + '/' + id)
    }
    return res.data ?? null
  } catch (err) {
    if (isMissingTableError(err)) return null
    throw err
  }
}

async function safeQueryAll<T extends Record<string, unknown>>(
  collection: string,
  limit = 2000
): Promise<Array<T & { id: string }>> {
  try {
    const res = await db().queryDocs<T>({
      collection,
      filters: [],
      pagination: { limit },
    })
    if (!res.success) {
      if (isMissingTableError(res.error)) return []
      throw res.error || new Error('Failed to query ' + collection)
    }
    return res.data ?? []
  } catch (err) {
    if (isMissingTableError(err)) return []
    throw err
  }
}

async function safeUpsertDoc<T extends Record<string, unknown>>(
  collection: string,
  id: string,
  record: T
): Promise<T> {
  const existing = await db().readDoc<T>(collection, id)
  if (!existing.success) {
    throw existing.error || new Error('Failed to read ' + collection + '/' + id)
  }
  if (existing.success && existing.data) {
    const upd = await db().updateDoc(collection, id, record)
    if (!upd.success) throw upd.error || new Error(`Failed to update ${collection}/${id}`)
    return record
  }
  const created = await db().createDoc(collection, record, { id })
  if (!created.success) throw created.error || new Error(`Failed to create ${collection}/${id}`)
  return record
}

export function createDbCrmCampaignsStore(): CrmCampaignsStore {
  return {
    async getPool(id) {
      return (await safeReadDoc<CrmProspectPool & Record<string, unknown>>(C.pools, id)) as CrmProspectPool | null
    },
    async getPoolBySlug(slug) {
      const all = (await safeQueryAll<CrmProspectPool & Record<string, unknown>>(C.pools, 500)) as CrmProspectPool[]
      return all.find((p) => p.slug === slug && p.status !== 'deleted') ?? null
    },
    async listPools(q = {}) {
      const all = (await safeQueryAll<CrmProspectPool & Record<string, unknown>>(C.pools, 500)) as CrmProspectPool[]
      const items = all
        .filter((p) => matchesPool(p, q))
        .sort((a, b) => (b.updatedAt || '').localeCompare(a.updatedAt || ''))
      return q.limit ? items.slice(0, q.limit) : items
    },
    async savePool(pool) {
      await safeUpsertDoc(C.pools, pool.id, pool as unknown as Record<string, unknown>)
      return pool
    },

    async getProspect(id) {
      return (await safeReadDoc<CrmProspect & Record<string, unknown>>(C.prospects, id)) as CrmProspect | null
    },
    async listProspects(q = {}) {
      const all = (await safeQueryAll<CrmProspect & Record<string, unknown>>(C.prospects, 5000)) as CrmProspect[]
      const filtered = all
        .filter((p) => matchesProspect(p, q))
        .sort((a, b) => {
          const ra = typeof a.rank === 'number' ? a.rank : Number.MAX_SAFE_INTEGER
          const rb = typeof b.rank === 'number' ? b.rank : Number.MAX_SAFE_INTEGER
          if (ra !== rb) return ra - rb
          return (b.updatedAt || '').localeCompare(a.updatedAt || '')
        })
      const total = filtered.length
      const offset = Math.max(0, q.offset ?? 0)
      const limit = q.limit && q.limit > 0 ? q.limit : 200
      return { items: filtered.slice(offset, offset + limit), total }
    },
    async saveProspect(prospect) {
      await safeUpsertDoc(C.prospects, prospect.id, prospect as unknown as Record<string, unknown>)
      return prospect
    },

    async getMessage(id) {
      return (await safeReadDoc<CrmProspectMessage & Record<string, unknown>>(C.messages, id)) as CrmProspectMessage | null
    },
    async findMessageByMessageId(messageId) {
      const target = normalizeMessageIdHeader(messageId)
      if (!target) return null
      const all = (await safeQueryAll<CrmProspectMessage & Record<string, unknown>>(C.messages, 5000)) as CrmProspectMessage[]
      return (
        all.find(
          (m) =>
            m.status !== 'deleted' &&
            typeof m.messageId === 'string' &&
            normalizeMessageIdHeader(m.messageId) === target
        ) ?? null
      )
    },
    async listMessages(q = {}) {
      const all = (await safeQueryAll<CrmProspectMessage & Record<string, unknown>>(C.messages, 5000)) as CrmProspectMessage[]
      const filtered = all
        .filter((m) => matchesMessage(m, q))
        .sort((a, b) => (b.updatedAt || '').localeCompare(a.updatedAt || ''))
      const total = filtered.length
      const offset = Math.max(0, q.offset ?? 0)
      const limit = q.limit && q.limit > 0 ? q.limit : 200
      return { items: filtered.slice(offset, offset + limit), total }
    },
    async saveMessage(message) {
      await safeUpsertDoc(C.messages, message.id, message as unknown as Record<string, unknown>)
      return message
    },
  }
}

let defaultStore: CrmCampaignsStore | null = null

export function getCrmCampaignsStore(): CrmCampaignsStore {
  if (!defaultStore) defaultStore = createDbCrmCampaignsStore()
  return defaultStore
}

export function setCrmCampaignsStoreForTesting(store: CrmCampaignsStore | null): void {
  defaultStore = store
}
