/**
 * Idempotent CSV / JSON importer for Ring L1 CRM Campaign Tracker.
 * Supports:
 *   1) ring-support/outreach-tracker.csv:
 *      rank,organization,channel,contact_email,contact_or_inquiry_url,status,batch,updated_at,notes
 *   2) domain-seller/outreach-tracker.csv:
 *      domain,rank,company,current_domain,recipient_email,sender_email,offer_bin_usd,status,sent_at_kyiv,message_id,reply_at_kyiv,reply_summary,offer_amount_usd,next_step,notes
 *   3) Generic JSON rows with organization/name/email/contactFormUrl/status/channel/notes.
 *
 * Handles rows WITHOUT email cleanly (contact forms, manual outreach, social).
 * Dedupe order:
 *   (1) normalized email (lowercased)
 *   (2) normalized contactFormUrl / website (host + path, lowercase, trailing slash stripped)
 *   (3) normalized organization name within the same pool
 */
import crypto from 'crypto'
import {
  DEFAULT_POOL_STAGES,
  type CrmProspect,
  type CrmProspectMessage,
  type CsvImportReport,
  type MessageChannel,
  type ProspectKind,
  type ProspectStatus,
} from '../types'
import { getCrmCampaignsStore, type CrmCampaignsStore } from '../repositories/store'

export interface ImportRowInput {
  rank?: number | string
  organization?: string
  company?: string
  name?: string
  kind?: ProspectKind
  channel?: string
  email?: string
  contact_email?: string
  recipient_email?: string
  sender_email?: string
  contact_or_inquiry_url?: string
  contactFormUrl?: string
  website?: string
  current_domain?: string
  domain?: string
  status?: string
  batch?: string
  updated_at?: string
  sent_at_kyiv?: string
  message_id?: string
  reply_at_kyiv?: string
  reply_summary?: string
  notes?: string
  next_step?: string
  country?: string
  focusCategory?: string
  source?: string
  tags?: string[]
}

/** RFC 4180 CSV parser supporting quoted fields, commas, and embedded newlines. */
export function parseCsvText(csvText: string): Array<Record<string, string>> {
  const rows: string[][] = []
  let currentRow: string[] = []
  let field = ''
  let inQuotes = false

  const input = csvText.replace(/^\uFEFF/, '')
  for (let i = 0; i < input.length; i++) {
    const ch = input[i]
    if (inQuotes) {
      if (ch === '"') {
        if (input[i + 1] === '"') {
          field += '"'
          i++
        } else {
          inQuotes = false
        }
      } else {
        field += ch
      }
    } else if (ch === '"') {
      inQuotes = true
    } else if (ch === ',') {
      currentRow.push(field)
      field = ''
    } else if (ch === '\n') {
      currentRow.push(field)
      rows.push(currentRow)
      currentRow = []
      field = ''
    } else if (ch === '\r') {
      if (input[i + 1] === '\n') i++
      currentRow.push(field)
      rows.push(currentRow)
      currentRow = []
      field = ''
    } else {
      field += ch
    }
  }
  if (field.length > 0 || currentRow.length > 0) {
    currentRow.push(field)
    rows.push(currentRow)
  }

  const nonEmpty = rows.filter((r) => r.some((cell) => cell.trim() !== ''))
  if (nonEmpty.length < 2) return []

  const headers = nonEmpty[0].map((h) => h.trim())
  const records: Array<Record<string, string>> = []
  for (let i = 1; i < nonEmpty.length; i++) {
    const row = nonEmpty[i]
    const obj: Record<string, string> = {}
    for (let j = 0; j < headers.length; j++) {
      if (headers[j]) obj[headers[j]] = (row[j] ?? '').trim()
    }
    records.push(obj)
  }
  return records
}

export function normalizeUrlKey(raw?: string): string {
  if (!raw) return ''
  const trimmed = raw.trim()
  if (!trimmed) return ''
  try {
    const withProto = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`
    const u = new URL(withProto)
    const host = u.hostname.toLowerCase().replace(/^www\./, '')
    const path = u.pathname.replace(/\/+$/, '').toLowerCase()
    return `${host}${path}`
  } catch {
    return trimmed.toLowerCase().replace(/^https?:\/\//, '').replace(/^www\./, '').replace(/\/+$/, '')
  }
}

export function extractHost(raw?: string): string | undefined {
  if (!raw) return undefined
  const trimmed = raw.trim()
  if (!trimmed) return undefined
  if (trimmed.includes('@') && !trimmed.includes('://')) {
    const at = trimmed.lastIndexOf('@')
    return trimmed.slice(at + 1).toLowerCase().replace(/^www\./, '')
  }
  try {
    const withProto = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`
    const u = new URL(withProto)
    return u.hostname.toLowerCase().replace(/^www\./, '')
  } catch {
    return undefined
  }
}

export function normalizeOrgKey(raw?: string): string {
  return (raw || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9\u0400-\u04ff]+/g, ' ')
    .trim()
}

function mapCsvStatus(raw?: string): { status: ProspectStatus; unmapped?: string } {
  const s = (raw || '').trim().toLowerCase()
  switch (s) {
    case '':
    case 'pending':
    case 'new':
    case 'queued':
      return { status: 'new' }
    case 'prepared':
    case 'draft':
      return { status: 'prepared' }
    case 'sent':
    case 'submitted':
    case 'contacted':
    case 'bounced':
      return { status: 'contacted' }
    case 'replied':
      return { status: 'replied' }
    case 'qualified':
    case 'negotiating':
      return { status: 'qualified' }
    case 'converted':
    case 'won':
      return { status: 'converted' }
    case 'skipped':
    case 'closed':
      return { status: 'skipped' }
    default:
      return { status: 'new', unmapped: raw }
  }
}

function mapCsvChannel(raw?: string, hasEmail?: boolean): MessageChannel {
  const c = (raw || '').trim().toLowerCase()
  if (c === 'email') return 'email'
  if (c === 'form' || c === 'website_form' || c === 'contact_form') return 'website_form'
  if (c === 'linkedin') return 'linkedin'
  if (c === 'x' || c === 'twitter') return 'x'
  if (c === 'telegram' || c === 'tg') return 'telegram'
  if (c === 'manual') return 'manual'
  return hasEmail ? 'email' : 'website_form'
}

function deterministicImportMessageId(prospectId: string, poolId: string, channel: string, status: string, batch: string): string {
  const hash = crypto
    .createHash('sha256')
    .update(`${prospectId}|${poolId}|${channel}|${status}|${batch}`)
    .digest('hex')
    .slice(0, 16)
  return `cmsg_imp_${hash}`
}

export async function importProspectsRows(options: {
  rows: ImportRowInput[]
  poolId: string
  poolSlug?: string
  campaignTag?: string
  ownerUserId: string
  actorId: string
  dryRun?: boolean
  store?: CrmCampaignsStore
}): Promise<CsvImportReport> {
  const store = options.store ?? getCrmCampaignsStore()
  const dryRun = Boolean(options.dryRun)
  const now = new Date().toISOString()

  // Ensure pool exists when not dryRun
  let pool = await store.getPool(options.poolId)
  if (!pool && options.poolSlug) {
    pool = await store.getPoolBySlug(options.poolSlug)
  }
  const poolId = pool?.id || options.poolId
  const campaignTag = options.campaignTag || pool?.campaignTag || options.poolSlug || poolId

  if (!pool && !dryRun) {
    const slug = (options.poolSlug || poolId).toLowerCase().replace(/[^a-z0-9-]+/g, '-')
    pool = await store.savePool({
      id: poolId,
      slug,
      name: options.poolSlug || poolId,
      campaignTag,
      status: 'active',
      ownerUserId: options.ownerUserId,
      stages: [...DEFAULT_POOL_STAGES],
      tags: ['imported'],
      createdAt: now,
      updatedAt: now,
    })
  }

  const { items: existingProspects } = await store.listProspects({ limit: 5000 })

  // Build in-memory lookup maps (updated as we process rows for intra-CSV dedupe)
  const byEmail = new Map<string, CrmProspect>()
  const byUrl = new Map<string, CrmProspect>()
  const byOrgInPool = new Map<string, CrmProspect>()

  const indexProspect = (p: CrmProspect) => {
    if (p.email) byEmail.set(p.email.toLowerCase(), p)
    for (const a of p.altEmails || []) byEmail.set(a.toLowerCase(), p)
    const u1 = normalizeUrlKey(p.contactFormUrl)
    if (u1) byUrl.set(u1, p)
    const u2 = normalizeUrlKey(p.website)
    if (u2) byUrl.set(u2, p)
    if ((p.poolIds || []).includes(poolId)) {
      const ok = normalizeOrgKey(p.organization || p.name)
      if (ok) byOrgInPool.set(ok, p)
    }
  }
  for (const p of existingProspects) indexProspect(p)

  const report: CsvImportReport = {
    dryRun,
    poolId,
    totalRows: options.rows.length,
    toCreate: 0,
    toUpdate: 0,
    duplicatesMerged: 0,
    messagesLogged: 0,
    unmappedStatuses: [],
    missingEmailCount: 0,
    warnings: [],
  }

  const unmappedSet = new Set<string>()
  const seenIdsThisImport = new Set<string>()

  for (let idx = 0; idx < options.rows.length; idx++) {
    const r = options.rows[idx]
    const organization = (r.organization || r.company || r.name || '').trim()
    const name = (r.name || organization).trim()
    const email = (r.email || r.contact_email || r.recipient_email || '').trim().toLowerCase() || undefined
    const rawUrl = (r.contact_or_inquiry_url || r.contactFormUrl || '').trim() || undefined
    const website = (r.website || r.current_domain || (rawUrl && !/contact|inquiry|form/i.test(rawUrl) ? rawUrl : '') || '').trim() || undefined
    const contactFormUrl = rawUrl || undefined

    if (!organization && !email && !rawUrl) {
      report.warnings.push(`Row ${idx + 1}: skipped empty row (no organization, email, or URL).`)
      continue
    }

    if (!email) report.missingEmailCount++

    const { status: mappedStatus, unmapped } = mapCsvStatus(r.status)
    if (unmapped) unmappedSet.add(unmapped)

    const channel = mapCsvChannel(r.channel, Boolean(email))
    const urlKey = normalizeUrlKey(contactFormUrl || website)
    const orgKey = normalizeOrgKey(organization)
    const domain =
      extractHost(r.current_domain) ||
      extractHost(website) ||
      extractHost(contactFormUrl) ||
      extractHost(email)

    const rankNum =
      typeof r.rank === 'number'
        ? r.rank
        : r.rank && !Number.isNaN(Number(r.rank))
          ? Number(r.rank)
          : undefined

    // Dedupe in exact priority order: (1) email, (2) URL host+path, (3) org name within same pool
    const existing =
      (email ? byEmail.get(email) : undefined) ||
      (urlKey ? byUrl.get(urlKey) : undefined) ||
      (orgKey ? byOrgInPool.get(orgKey) : undefined)

    const rawStatusLower = (r.status || '').trim().toLowerCase()
    const isBounced = rawStatusLower === 'bounced'
    const batch = (r.batch || r.domain || '').trim() || undefined
    const combinedNotes = [r.notes, r.next_step ? `Next step: ${r.next_step}` : ''].filter(Boolean).join(' | ') || undefined
    const sentAt = (r.sent_at_kyiv || r.updated_at || '').trim() || undefined

    let targetProspect: CrmProspect

    if (existing) {
      if (seenIdsThisImport.has(existing.id)) {
        report.duplicatesMerged++
      } else {
        report.toUpdate++
        seenIdsThisImport.add(existing.id)
      }
      const poolIds = existing.poolIds.includes(poolId)
        ? existing.poolIds
        : [...existing.poolIds, poolId]
      const stageByPool = {
        ...(existing.stageByPool || {}),
        [poolId]: existing.stageByPool?.[poolId] || mappedStatus,
      }
      targetProspect = {
        ...existing,
        organization: existing.organization || organization,
        name: existing.name || name,
        email: existing.email || email,
        domain: existing.domain || domain,
        website: existing.website || website,
        contactFormUrl: existing.contactFormUrl || contactFormUrl,
        rank: existing.rank ?? rankNum,
        batch: existing.batch || batch,
        notes: existing.notes || combinedNotes,
        poolIds,
        stageByPool,
        bounced: existing.bounced || isBounced || undefined,
        updatedAt: now,
      }
      if (!dryRun) {
        await store.saveProspect(targetProspect)
      }
      indexProspect(targetProspect)
    } else {
      report.toCreate++
      const id = `cpro_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`
      seenIdsThisImport.add(id)
      targetProspect = {
        id,
        kind: r.kind || 'entity',
        status: mappedStatus,
        poolIds: [poolId],
        stageByPool: { [poolId]: mappedStatus },
        ownerUserId: options.ownerUserId,
        name: name || organization || email || 'Unnamed Prospect',
        organization: organization || name || email || 'Unnamed Organization',
        email,
        altEmails: [],
        domain,
        website,
        contactFormUrl,
        country: r.country || undefined,
        focusCategory: r.focusCategory || undefined,
        rank: rankNum,
        batch,
        source: r.source || 'csv-import',
        tags: r.tags ? [...r.tags] : [],
        notes: combinedNotes,
        lastContactedAt: rawStatusLower === 'sent' || rawStatusLower === 'submitted' ? (sentAt || now) : undefined,
        lastRepliedAt: rawStatusLower === 'replied' ? (r.reply_at_kyiv || now) : undefined,
        totalMessages: 0,
        bounced: isBounced || undefined,
        createdAt: now,
        updatedAt: now,
      }
      if (!dryRun) {
        await store.saveProspect(targetProspect)
      }
      indexProspect(targetProspect)
    }

    // Log historical outbound message for sent / submitted rows (idempotent deterministic ID)
    if (rawStatusLower === 'sent' || rawStatusLower === 'submitted') {
      const msgStatus = rawStatusLower === 'submitted' ? 'submitted' : 'sent'
      const msgChannel: MessageChannel = rawStatusLower === 'submitted' ? 'website_form' : channel
      const msgId = deterministicImportMessageId(
        targetProspect.id,
        poolId,
        msgChannel,
        msgStatus,
        batch || ''
      )
      const existingMsg = await store.getMessage(msgId)
      if (!existingMsg) {
        report.messagesLogged++
        if (!dryRun) {
          const logged: CrmProspectMessage = {
            id: msgId,
            prospectId: targetProspect.id,
            poolId,
            campaignTag,
            domain: targetProspect.domain,
            channel: msgChannel,
            direction: 'outbound',
            deliveryMode: 'logged',
            status: msgStatus,
            fromEmail: r.sender_email || undefined,
            recipientEmail: targetProspect.email,
            company: targetProspect.organization,
            subject: `Imported ${msgChannel} outreach (${batch || campaignTag})`,
            body: combinedNotes || `Imported as ${msgStatus}`,
            linklessHtml: true,
            targetUrl: msgChannel === 'website_form' ? contactFormUrl : undefined,
            messageId: r.message_id || undefined,
            batch,
            sentAt: sentAt || now,
            replyAt: r.reply_at_kyiv || undefined,
            replySummary: r.reply_summary || undefined,
            notes: combinedNotes,
            createdBy: options.actorId,
            updatedBy: options.actorId,
            createdAt: now,
            updatedAt: now,
          }
          await store.saveMessage(logged)
          targetProspect = {
            ...targetProspect,
            totalMessages: (targetProspect.totalMessages || 0) + 1,
            lastContactedAt: targetProspect.lastContactedAt || sentAt || now,
          }
          await store.saveProspect(targetProspect)
        }
      }
    }
  }

  report.unmappedStatuses = [...unmappedSet]
  return report
}
