import 'server-only'

import { randomUUID } from 'crypto'
import { db } from '@/lib/database'
import { logger } from '@/lib/logger'
import { getSystemConfigSnapshot } from '@/lib/ring-config-core'
import type { EmailConfig, ResolvedCrmChannel } from '@/features/email-crm/pipeline/imap/config'
import {
  DEFAULT_MEMBER_CHANNEL_AI,
  type MemberChannelAiSettings,
  type MemberChannelRecord,
  type PublicMemberChannel,
} from '@/features/email-crm/types/member-channel'
import {
  decryptCrmSecret,
  encryptCrmSecret,
  isCrmSecretKeyConfigured,
} from '@/features/email-crm/lib/crm-secrets'
import { assertMailHostAllowed } from '@/features/email-crm/lib/host-guard'

export const MEMBER_CHANNELS_COLLECTION = 'email_crm_channels'

const MAX_TEXT = 2000

export function memberChannelsEnabled(): boolean {
  try {
    const cfg = getSystemConfigSnapshot().emailCrm
    if (cfg?.enabled === false) return false
    if (cfg?.memberChannels?.enabled === false) return false
  } catch {
    /* config unavailable: fall through */
  }
  return isCrmSecretKeyConfigured()
}

export function maxChannelsPerMember(): number {
  const env = Number(process.env.EMAIL_CRM_MAX_CHANNELS_PER_MEMBER)
  if (Number.isInteger(env) && env > 0) return env
  try {
    const n = getSystemConfigSnapshot().emailCrm?.memberChannels?.maxChannelsPerMember
    if (typeof n === 'number' && Number.isInteger(n) && n > 0) return n
  } catch {
    /* ignore */
  }
  return 3
}

function clip(value: unknown, max = MAX_TEXT): string {
  return String(value ?? '').slice(0, max)
}

function normalizeAi(input: Partial<MemberChannelAiSettings> | undefined, base: MemberChannelAiSettings) {
  return {
    autoDraft: input?.autoDraft === undefined ? base.autoDraft : Boolean(input.autoDraft),
    autoSend: input?.autoSend === undefined ? base.autoSend : Boolean(input.autoSend),
    persona: input?.persona === undefined ? base.persona : clip(input.persona, 500),
    tone: input?.tone === undefined ? base.tone : clip(input.tone, 300),
    instructions: input?.instructions === undefined ? base.instructions : clip(input.instructions),
  }
}

export function toPublicMemberChannel(id: string, r: MemberChannelRecord): PublicMemberChannel {
  return {
    id,
    ownerUserId: r.ownerUserId,
    name: r.name,
    kind: r.kind,
    flow: r.flow,
    enabled: r.enabled,
    imapHost: r.imap?.host ?? '',
    imapPort: r.imap?.port ?? 993,
    imapUser: r.imap?.user ?? '',
    mailbox: r.imap?.mailbox ?? 'INBOX',
    smtpHost: r.smtp?.host ?? '',
    smtpPort: r.smtp?.port ?? 587,
    smtpUser: r.smtp?.user ?? '',
    smtpFrom: r.smtp?.from ?? null,
    hasImapPassword: Boolean(r.secretsEnc?.imapPassword),
    hasSmtpPassword: Boolean(r.secretsEnc?.smtpPassword),
    ai: { ...DEFAULT_MEMBER_CHANNEL_AI, ...(r.ai || {}) },
    status: r.status || {},
    createdAt: r.createdAt,
    updatedAt: r.updatedAt,
  }
}

/** Decrypts secrets into the runtime channel shape used by IMAP/SMTP code. Server-only. */
export function toResolvedMemberChannel(id: string, r: MemberChannelRecord): ResolvedCrmChannel {
  const imapPassword = decryptCrmSecret(r.secretsEnc?.imapPassword)
  const smtpPassword = decryptCrmSecret(r.secretsEnc?.smtpPassword) || imapPassword
  const smtpPort = r.smtp?.port || 587
  const config: EmailConfig = {
    host: r.imap.host,
    port: r.imap.port || 993,
    tls: r.imap.tls !== false,
    tlsRejectUnauthorized: true,
    user: r.imap.user,
    password: imapPassword,
    smtp: {
      host: r.smtp?.host || r.imap.host,
      port: smtpPort,
      secure: smtpPort === 465,
      auth: { user: r.smtp?.user || r.imap.user, pass: smtpPassword },
      from: r.smtp?.from || undefined,
    },
    polling: {
      interval: parseInt(process.env.EMAIL_POLLING_INTERVAL || '30000', 10),
      batchSize: parseInt(process.env.EMAIL_CRM_MEMBER_BATCH_SIZE || process.env.EMAIL_BATCH_SIZE || '10', 10),
    },
    mailbox: r.imap.mailbox || 'INBOX',
    processedFolder: process.env.EMAIL_PROCESSED_FOLDER || 'Processed',
    spamFolder: process.env.EMAIL_SPAM_FOLDER || 'Spam',
  }
  return {
    id,
    name: r.name,
    flow: r.flow || 'standard',
    config,
    ownerUserId: r.ownerUserId,
    ai: { ...DEFAULT_MEMBER_CHANNEL_AI, ...(r.ai || {}) },
    billingPaused: Boolean(r.status?.billingPaused),
  }
}

export interface MemberChannelInput {
  name?: string
  flow?: MemberChannelRecord['flow']
  enabled?: boolean
  imap?: { host?: string; port?: number; user?: string; password?: string; mailbox?: string; tls?: boolean }
  smtp?: { host?: string; port?: number; user?: string; password?: string; from?: string | null }
  ai?: Partial<MemberChannelAiSettings>
}

export class ChannelInputError extends Error {
  constructor(public readonly code: string, message: string) {
    super(message)
    this.name = 'ChannelInputError'
  }
}

const FLOWS = new Set(['standard', 'ingest_only', 'tasks_only'])

async function validateHosts(record: MemberChannelRecord): Promise<void> {
  await assertMailHostAllowed(record.imap.host, record.imap.port, 'imap')
  await assertMailHostAllowed(record.smtp.host, record.smtp.port, 'smtp')
}

export const CrmChannelService = {
  async list(filter: { ownerUserId?: string } = {}): Promise<Array<MemberChannelRecord & { id: string }>> {
    const result = await db().queryDocs<MemberChannelRecord>({
      collection: MEMBER_CHANNELS_COLLECTION,
      filters: filter.ownerUserId ? [{ field: 'ownerUserId', operator: '=', value: filter.ownerUserId }] : [],
      orderBy: [{ field: 'createdAt', direction: 'asc' }],
      pagination: { limit: 500 },
    })
    if (!result.success || !result.data) return []
    return result.data
  },

  async listEnabled(): Promise<Array<MemberChannelRecord & { id: string }>> {
    const result = await db().queryDocs<MemberChannelRecord>({
      collection: MEMBER_CHANNELS_COLLECTION,
      filters: [{ field: 'enabled', operator: '=', value: 'true' }],
      orderBy: [{ field: 'createdAt', direction: 'asc' }],
      pagination: { limit: 1000 },
    })
    if (!result.success || !result.data) return []
    return result.data.filter((r) => r.enabled === true)
  },

  async get(id: string): Promise<(MemberChannelRecord & { id: string }) | null> {
    if (!id) return null
    const res = await db().readDoc<MemberChannelRecord>(MEMBER_CHANNELS_COLLECTION, id)
    return res.success && res.data ? res.data : null
  },

  async create(ownerUserId: string, input: MemberChannelInput): Promise<MemberChannelRecord & { id: string }> {
    const existing = await this.list({ ownerUserId })
    if (existing.filter((c) => c.enabled).length >= maxChannelsPerMember()) {
      throw new ChannelInputError('limit', 'Mailbox limit reached')
    }
    const imap = input.imap || {}
    const smtp = input.smtp || {}
    if (!imap.host || !imap.user || !imap.password) {
      throw new ChannelInputError('imap_required', 'IMAP host, user and password are required')
    }
    const now = new Date().toISOString()
    const record: MemberChannelRecord = {
      ownerUserId,
      name: clip(input.name || imap.user, 120),
      kind: 'imap',
      flow: FLOWS.has(String(input.flow)) ? (input.flow as MemberChannelRecord['flow']) : 'standard',
      enabled: input.enabled !== false,
      imap: {
        host: clip(imap.host, 253).trim(),
        port: Number(imap.port) || 993,
        user: clip(imap.user, 320).trim(),
        mailbox: clip(imap.mailbox || 'INBOX', 200),
        tls: imap.tls !== false,
      },
      smtp: {
        host: clip(smtp.host || imap.host, 253).trim(),
        port: Number(smtp.port) || 587,
        user: clip(smtp.user || imap.user, 320).trim(),
        from: smtp.from ? clip(smtp.from, 320) : null,
      },
      secretsEnc: {
        imapPassword: encryptCrmSecret(String(imap.password)),
        smtpPassword: smtp.password ? encryptCrmSecret(String(smtp.password)) : null,
      },
      ai: normalizeAi(input.ai, DEFAULT_MEMBER_CHANNEL_AI),
      status: { billingPaused: false },
      createdAt: now,
      updatedAt: now,
    }
    await validateHosts(record)
    const id = `ch_${randomUUID()}`
    const created = await db().createDoc(MEMBER_CHANNELS_COLLECTION, record, { id })
    if (!created.success) throw created.error || new Error('Failed to create channel')
    logger.info('[CrmChannelService] Member channel created', { id, ownerUserId })
    return { ...record, id }
  },

  async update(id: string, input: MemberChannelInput): Promise<(MemberChannelRecord & { id: string }) | null> {
    const current = await this.get(id)
    if (!current) return null
    const imap = input.imap || {}
    const smtp = input.smtp || {}
    const next: MemberChannelRecord = {
      ...current,
      name: input.name !== undefined ? clip(input.name, 120) : current.name,
      flow: FLOWS.has(String(input.flow)) ? (input.flow as MemberChannelRecord['flow']) : current.flow,
      enabled: input.enabled === undefined ? current.enabled : Boolean(input.enabled),
      imap: {
        host: imap.host !== undefined ? clip(imap.host, 253).trim() : current.imap.host,
        port: imap.port !== undefined ? Number(imap.port) || 993 : current.imap.port,
        user: imap.user !== undefined ? clip(imap.user, 320).trim() : current.imap.user,
        mailbox: imap.mailbox !== undefined ? clip(imap.mailbox || 'INBOX', 200) : current.imap.mailbox,
        tls: imap.tls !== undefined ? imap.tls !== false : current.imap.tls,
      },
      smtp: {
        host: smtp.host !== undefined ? clip(smtp.host, 253).trim() : current.smtp.host,
        port: smtp.port !== undefined ? Number(smtp.port) || 587 : current.smtp.port,
        user: smtp.user !== undefined ? clip(smtp.user, 320).trim() : current.smtp.user,
        from: smtp.from !== undefined ? (smtp.from ? clip(smtp.from, 320) : null) : current.smtp.from ?? null,
      },
      secretsEnc: {
        // Blank password keeps the stored one.
        imapPassword: imap.password ? encryptCrmSecret(String(imap.password)) : current.secretsEnc?.imapPassword ?? null,
        smtpPassword: smtp.password ? encryptCrmSecret(String(smtp.password)) : current.secretsEnc?.smtpPassword ?? null,
      },
      ai: normalizeAi(input.ai, { ...DEFAULT_MEMBER_CHANNEL_AI, ...(current.ai || {}) }),
      updatedAt: new Date().toISOString(),
    }
    await validateHosts(next)
    const { id: _omit, ...data } = next as MemberChannelRecord & { id?: string }
    const res = await db().updateDoc(MEMBER_CHANNELS_COLLECTION, id, data)
    if (!res.success) throw res.error || new Error('Failed to update channel')
    return { ...next, id }
  },

  /** Disable and wipe secrets. Threads, messages and drafts are kept. */
  async disable(id: string): Promise<boolean> {
    const current = await this.get(id)
    if (!current) return false
    const { id: _omit, ...data } = current
    const now = new Date().toISOString()
    const res = await db().updateDoc(MEMBER_CHANNELS_COLLECTION, id, {
      ...data,
      enabled: false,
      secretsEnc: { imapPassword: null, smtpPassword: null },
      disabledAt: now,
      updatedAt: now,
    })
    return res.success
  },

  async patchStatus(id: string, patch: Partial<MemberChannelRecord['status']>): Promise<void> {
    const current = await this.get(id)
    if (!current) return
    const { id: _omit, ...data } = current
    await db().updateDoc(MEMBER_CHANNELS_COLLECTION, id, {
      ...data,
      status: { ...(current.status || {}), ...patch },
    })
  },

  /** Resume AI on every paused channel of an owner (after a top-up). */
  async resumeBilling(ownerUserId: string): Promise<number> {
    const channels = await this.list({ ownerUserId })
    let n = 0
    for (const ch of channels) {
      if (ch.status?.billingPaused) {
        await this.patchStatus(ch.id, { billingPaused: false, billingPausedAt: null })
        n++
      }
    }
    return n
  },
}
