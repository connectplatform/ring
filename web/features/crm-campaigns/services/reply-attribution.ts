/**
 * Inbound reply & bounce attribution for Ring L1 CRM Campaign Tracker.
 * Matches incoming emails to crm_prospect_messages + crm_prospects by:
 *   1) In-Reply-To / References against outbound messageId
 *   2) Exact sender email against prospect email / altEmails[]
 *   3) Sender domain against prospect domain (excluding freemail domains)
 * Also detects DSN/bounce messages (mailer-daemon, Delivery Status Notification, 5.x.x).
 */
import crypto from 'crypto'
import type { CrmProspect, CrmProspectMessage, ReplyAttributionResult } from '../types'
import { getCrmCampaignsStore, type CrmCampaignsStore } from '../repositories/store'

export const FREEMAIL_DOMAINS = new Set([
  'gmail.com',
  'googlemail.com',
  'outlook.com',
  'hotmail.com',
  'live.com',
  'msn.com',
  'yahoo.com',
  'ymail.com',
  'icloud.com',
  'me.com',
  'mac.com',
  'proton.me',
  'protonmail.com',
  'pm.me',
  'aol.com',
  'zoho.com',
  'fastmail.com',
  'gmx.com',
  'gmx.de',
  'web.de',
  'ukr.net',
  'i.ua',
  'meta.ua',
  'mail.ru',
  'yandex.ru',
  'yandex.com',
])

export interface InboundEmailEventInput {
  fromEmail: string
  fromName?: string
  subject: string
  bodyText?: string
  messageId?: string
  inReplyTo?: string
  references?: string[]
  threadId?: string
  receivedAt?: string
  /** Optional explicit event override from webhook ('reply' | 'bounce'). */
  eventKind?: 'reply' | 'bounce'
  /** Optional bounced recipient email when parsed from DSN body/headers. */
  bouncedRecipient?: string
}

const BOUNCE_SENDER_RE = /^(mailer-daemon|postmaster|mail-delivery|bounce|daemon)@/i
const BOUNCE_SUBJECT_RE =
  /(delivery status notification|undeliverable|returned mail|mail delivery failed|failure notice|delivery failure|could not be delivered)/i
const BOUNCE_BODY_RE =
  /(\b5\.[0-7]\.[0-9]\b|\b550\s+5\.|user unknown|address rejected|mailbox unavailable|does not exist|no such user)/i
const EMAIL_IN_TEXT_RE = /[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/gi

export function normalizeEmail(value?: string | null): string {
  return (value || '').trim().toLowerCase()
}

export function extractDomainFromEmail(email?: string | null): string | undefined {
  const norm = normalizeEmail(email)
  const at = norm.lastIndexOf('@')
  if (at < 0 || at === norm.length - 1) return undefined
  return norm.slice(at + 1).replace(/^www\./, '')
}

export function isBounceMessage(input: InboundEmailEventInput): boolean {
  if (input.eventKind === 'bounce') return true
  if (input.eventKind === 'reply') return false
  const from = normalizeEmail(input.fromEmail)
  if (BOUNCE_SENDER_RE.test(from)) return true
  if (BOUNCE_SUBJECT_RE.test(input.subject || '')) return true
  if (input.bodyText && BOUNCE_BODY_RE.test(input.bodyText) && /delivery|undeliver|bounce|failed/i.test(input.subject || input.bodyText)) {
    return true
  }
  return false
}

function parseHeaderMessageIds(inReplyTo?: string, references?: string[]): string[] {
  const out: string[] = []
  const pushTokens = (raw?: string) => {
    if (!raw) return
    const matches = raw.match(/<[^>]+>/g)
    if (matches && matches.length > 0) {
      for (const m of matches) out.push(m.trim())
    } else {
      for (const part of raw.split(/\s+/)) {
        if (part.trim()) out.push(part.trim())
      }
    }
  }
  pushTokens(inReplyTo)
  for (const r of references || []) pushTokens(r)
  return [...new Set(out)]
}

function extractCandidateEmailsFromDsn(input: InboundEmailEventInput): string[] {
  const out = new Set<string>()
  if (input.bouncedRecipient) out.add(normalizeEmail(input.bouncedRecipient))
  if (input.bodyText) {
    const found = input.bodyText.match(EMAIL_IN_TEXT_RE) || []
    for (const e of found) {
      const n = normalizeEmail(e)
      if (!BOUNCE_SENDER_RE.test(n)) out.add(n)
    }
  }
  return [...out]
}

export async function attributeInboundEmail(
  input: InboundEmailEventInput,
  store: CrmCampaignsStore = getCrmCampaignsStore()
): Promise<ReplyAttributionResult> {
  const bounce = isBounceMessage(input)
  const now = input.receivedAt || new Date().toISOString()
  const headerIds = parseHeaderMessageIds(input.inReplyTo, input.references)

  let matchedMessage: CrmProspectMessage | null = null
  let matchedProspect: CrmProspect | null = null
  let matchedBy: 'header' | 'email' | 'domain' | undefined

  // 1) Match by In-Reply-To / References against outbound messageId
  for (const hid of headerIds) {
    const found = await store.findMessageByMessageId(hid)
    if (found) {
      matchedMessage = found
      matchedBy = 'header'
      if (found.prospectId) {
        matchedProspect = await store.getProspect(found.prospectId)
      }
      break
    }
  }

  // 2) Match by exact email (sender for reply, or DSN bounced recipient for bounce)
  if (!matchedProspect) {
    const candidateEmails = bounce
      ? extractCandidateEmailsFromDsn(input)
      : [normalizeEmail(input.fromEmail)].filter(Boolean)

    if (candidateEmails.length > 0) {
      const { items: allProspects } = await store.listProspects({ limit: 5000 })
      for (const cand of candidateEmails) {
        const hit = allProspects.find(
          (p) =>
            normalizeEmail(p.email) === cand ||
            (p.altEmails || []).some((a) => normalizeEmail(a) === cand)
        )
        if (hit) {
          matchedProspect = hit
          matchedBy = 'email'
          break
        }
      }

      // Also check outbound messages by recipientEmail if no prospect yet
      if (!matchedProspect && !matchedMessage) {
        const { items: allMsgs } = await store.listMessages({ direction: 'outbound', limit: 5000 })
        for (const cand of candidateEmails) {
          const m = allMsgs.find((x) => normalizeEmail(x.recipientEmail) === cand)
          if (m) {
            matchedMessage = m
            matchedBy = 'email'
            if (m.prospectId) matchedProspect = await store.getProspect(m.prospectId)
            break
          }
        }
      }
    }
  }

  // 3) Match by sender domain (excluding freemail domains; replies only)
  if (!matchedProspect && !bounce) {
    const senderDomain = extractDomainFromEmail(input.fromEmail)
    if (senderDomain && !FREEMAIL_DOMAINS.has(senderDomain)) {
      const { items: allProspects } = await store.listProspects({ limit: 5000 })
      const hit = allProspects.find((p) => (p.domain || '').toLowerCase() === senderDomain)
      if (hit) {
        matchedProspect = hit
        matchedBy = 'domain'
      }
    }
  }

  if (!matchedProspect && !matchedMessage) {
    return { matched: false }
  }

  // If we matched a prospect but not a specific outbound message, find the latest sent outbound message
  if (matchedProspect && !matchedMessage) {
    const { items: pMsgs } = await store.listMessages({
      prospectId: matchedProspect.id,
      direction: 'outbound',
      limit: 20,
    })
    matchedMessage = pMsgs.find((m) => m.status === 'sent' || m.status === 'submitted') ?? pMsgs[0] ?? null
  }

  const snippet = (input.bodyText || input.subject || '').trim().slice(0, 280)

  // Update original outbound message status
  if (matchedMessage) {
    const nextStatus = bounce ? 'bounced' : 'replied'
    await store.saveMessage({
      ...matchedMessage,
      status: nextStatus,
      replyAt: bounce ? matchedMessage.replyAt : now,
      replySummary: bounce ? (matchedMessage.replySummary || snippet) : snippet,
      error: bounce ? snippet : matchedMessage.error,
      threadId: input.threadId || matchedMessage.threadId,
      updatedBy: 'system:reply-attribution',
      updatedAt: now,
    })
  }

  // Log inbound message row
  const inboundId = `cmsg_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`
  const inboundMsg: CrmProspectMessage = {
    id: inboundId,
    prospectId: matchedProspect?.id ?? matchedMessage?.prospectId,
    poolId: matchedMessage?.poolId ?? matchedProspect?.poolIds?.[0],
    campaignTag: matchedMessage?.campaignTag,
    domain: matchedProspect?.domain ?? extractDomainFromEmail(input.fromEmail),
    channel: 'email',
    direction: 'inbound',
    deliveryMode: 'logged',
    status: bounce ? 'bounced' : 'replied',
    channelId: matchedMessage?.channelId,
    fromDisplayName: input.fromName,
    fromEmail: normalizeEmail(input.fromEmail),
    recipientEmail: matchedMessage?.fromEmail,
    company: matchedProspect?.organization ?? matchedMessage?.company,
    subject: input.subject || (bounce ? 'Bounce notification' : 'Reply'),
    body: (input.bodyText || '').slice(0, 10000),
    linklessHtml: true,
    messageId: input.messageId,
    inReplyTo: input.inReplyTo,
    threadId: input.threadId,
    replyAt: now,
    replySummary: snippet,
    createdBy: 'system:reply-attribution',
    updatedBy: 'system:reply-attribution',
    createdAt: now,
    updatedAt: now,
  }
  await store.saveMessage(inboundMsg)

  // Update prospect status / bounce flag
  if (matchedProspect) {
    const poolId = matchedMessage?.poolId ?? matchedProspect.poolIds?.[0]
    const nextStageByPool = { ...(matchedProspect.stageByPool || {}) }
    if (!bounce && poolId) {
      nextStageByPool[poolId] = 'replied'
    }
    const nextStatus = bounce
      ? matchedProspect.status
      : matchedProspect.status === 'converted' || matchedProspect.status === 'qualified'
        ? matchedProspect.status
        : 'replied'

    await store.saveProspect({
      ...matchedProspect,
      status: nextStatus,
      stageByPool: nextStageByPool,
      lastRepliedAt: bounce ? matchedProspect.lastRepliedAt : now,
      bounced: bounce ? true : matchedProspect.bounced,
      totalMessages: (matchedProspect.totalMessages || 0) + 1,
      updatedAt: now,
    })
  }

  return {
    matched: true,
    kind: bounce ? 'bounce' : 'reply',
    matchedBy,
    prospectId: matchedProspect?.id ?? matchedMessage?.prospectId,
    poolId: matchedMessage?.poolId ?? matchedProspect?.poolIds?.[0],
    originalMessageId: matchedMessage?.id,
    loggedMessageId: inboundId,
  }
}
