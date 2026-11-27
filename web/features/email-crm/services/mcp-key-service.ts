import 'server-only'

import { randomUUID } from 'crypto'
import { db } from '@/lib/database'
import { logger } from '@/lib/logger'
import { UserRolesArray } from '@/features/auth/user-role'
import type { McpActor } from '@/lib/auth/mcp-actor-context'
import type { McpTokenVerification } from '@/lib/auth/service-token'
import {
  generateMemberMcpToken,
  hashMcpToken,
  normalizeMcpKeyScopes,
  type McpKeyScope,
} from '@/lib/auth/mcp-key-format'
import { getMembershipEntitlementByUserId } from '@/features/membership/services/membership-entitlement'

export const MCP_KEYS_COLLECTION = 'mcp_access_keys'

export interface McpAccessKeyRecord extends Record<string, unknown> {
  keyHash: string
  prefix: string
  ownerUserId: string
  channelIds: string[]
  scopes: McpKeyScope[]
  label: string
  createdAt: string
  createdBy: string
  lastUsedAt?: string | null
  revokedAt?: string | null
}

export interface PublicMcpAccessKey {
  id: string
  prefix: string
  ownerUserId: string
  channelIds: string[]
  scopes: McpKeyScope[]
  label: string
  createdAt: string
  lastUsedAt: string | null
  revokedAt: string | null
}

const MAX_ACTIVE_KEYS_PER_OWNER = 10
const LAST_USED_WRITE_MS = 5 * 60 * 1000

export function toPublicMcpKey(id: string, r: McpAccessKeyRecord): PublicMcpAccessKey {
  return {
    id,
    prefix: r.prefix,
    ownerUserId: r.ownerUserId,
    channelIds: r.channelIds || [],
    scopes: r.scopes || ['email:read'],
    label: r.label,
    createdAt: r.createdAt,
    lastUsedAt: r.lastUsedAt ?? null,
    revokedAt: r.revokedAt ?? null,
  }
}

export const McpKeyService = {
  async list(ownerUserId?: string): Promise<Array<McpAccessKeyRecord & { id: string }>> {
    const result = await db().queryDocs<McpAccessKeyRecord>({
      collection: MCP_KEYS_COLLECTION,
      filters: ownerUserId ? [{ field: 'ownerUserId', operator: '=', value: ownerUserId }] : [],
      orderBy: [{ field: 'createdAt', direction: 'desc' }],
      pagination: { limit: 200 },
    })
    return result.success && result.data ? result.data : []
  },

  /** Returns the plain token ONCE. Only the sha256 hash is stored. */
  async create(params: {
    ownerUserId: string
    createdBy: string
    label: string
    channelIds?: string[]
    scopes?: unknown
  }): Promise<{ key: PublicMcpAccessKey; token: string }> {
    const active = (await this.list(params.ownerUserId)).filter((k) => !k.revokedAt)
    if (active.length >= MAX_ACTIVE_KEYS_PER_OWNER) {
      throw new Error('Agent key limit reached')
    }
    const { token, prefix, keyHash } = generateMemberMcpToken()
    const record: McpAccessKeyRecord = {
      keyHash,
      prefix,
      ownerUserId: params.ownerUserId,
      channelIds: (params.channelIds || []).filter(Boolean).slice(0, 20),
      scopes: normalizeMcpKeyScopes(params.scopes),
      label: String(params.label || 'Agent key').slice(0, 80),
      createdAt: new Date().toISOString(),
      createdBy: params.createdBy,
      lastUsedAt: null,
      revokedAt: null,
    }
    const id = `mk_${randomUUID()}`
    const created = await db().createDoc(MCP_KEYS_COLLECTION, record, { id })
    if (!created.success) throw created.error || new Error('Failed to create agent key')
    logger.info('[McpKeyService] Member agent key created', { id, ownerUserId: params.ownerUserId, prefix })
    return { key: toPublicMcpKey(id, record), token }
  },

  async revoke(id: string): Promise<boolean> {
    const res = await db().readDoc<McpAccessKeyRecord>(MCP_KEYS_COLLECTION, id)
    if (!res.success || !res.data) return false
    if (res.data.revokedAt) return true
    const { id: _omit, ...data } = res.data
    const upd = await db().updateDoc(MCP_KEYS_COLLECTION, id, { ...data, revokedAt: new Date().toISOString() })
    return upd.success
  },

  async get(id: string): Promise<(McpAccessKeyRecord & { id: string }) | null> {
    const res = await db().readDoc<McpAccessKeyRecord>(MCP_KEYS_COLLECTION, id)
    return res.success && res.data ? res.data : null
  },

  async findActiveByToken(token: string): Promise<(McpAccessKeyRecord & { id: string }) | null> {
    const result = await db().queryDocs<McpAccessKeyRecord>({
      collection: MCP_KEYS_COLLECTION,
      filters: [{ field: 'keyHash', operator: '=', value: hashMcpToken(token) }],
      pagination: { limit: 1 },
    })
    const row = result.success && result.data?.[0]
    if (!row || row.revokedAt) return null
    return row
  },

  async touch(row: McpAccessKeyRecord & { id: string }): Promise<void> {
    const last = row.lastUsedAt ? Date.parse(row.lastUsedAt) : 0
    if (Date.now() - last < LAST_USED_WRITE_MS) return
    const { id, ...data } = row
    await db().updateDoc(MCP_KEYS_COLLECTION, id, { ...data, lastUsedAt: new Date().toISOString() })
  },
}

/** Build the scoped actor for a member key, or explain why it is refused. */
export function buildScopedMcpActor(row: McpAccessKeyRecord & { id: string }): McpActor {
  return {
    id: row.ownerUserId,
    email: `mcp-key+${row.prefix}@member.local`,
    name: `Agent key ${row.label}`,
    role: UserRolesArray.member,
    scope: {
      kind: 'owner',
      ownerUserId: row.ownerUserId,
      channelIds: row.channelIds?.length ? [...row.channelIds] : undefined,
      scopes: [...(row.scopes || ['email:read'])],
      keyId: row.id,
    },
  }
}

export async function resolveMemberMcpActor(token: string): Promise<McpTokenVerification> {
  const row = await McpKeyService.findActiveByToken(token)
  if (!row) return { ok: false, error: 'Invalid service token', status: 401 }
  const entitlement = await getMembershipEntitlementByUserId(row.ownerUserId)
  if (!entitlement.entitled) {
    return { ok: false, error: 'Membership inactive: AI CRM access is paused', status: 403 }
  }
  McpKeyService.touch(row).catch(() => {})
  return { ok: true, actor: buildScopedMcpActor(row) }
}
