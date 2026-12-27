import 'server-only'
import nodemailer from 'nodemailer'
import {
  loadCrmChannels,
  resolveChannelById,
  type ResolvedCrmChannel,
} from '@/features/email-crm/pipeline/imap/config'
import { getCrmCampaignsConfig } from '@/lib/ring-config-core'
import type { CrmProspectMessage } from '../types'
import { getCrmCampaignsStore, type CrmCampaignsStore } from '../repositories/store'
import { checkLinklessGuardrails, renderLinklessHtml } from './linkless-guardrails'

export interface OutreachSendResult {
  id: string
  status: 'sent' | 'failed' | 'skipped'
  messageId?: string
  error?: string
}

export interface OutreachBatchResult {
  sent: number
  failed: number
  skipped: number
  results: OutreachSendResult[]
}

function formatFromHeader(displayName: string | undefined, email: string): string {
  const cleanName = (displayName || '').replace(/["\r\n]/g, '').trim()
  return cleanName ? `"${cleanName}" <${email}>` : email
}

async function resolveOutreachChannel(channelId?: string): Promise<ResolvedCrmChannel> {
  if (channelId) {
    const ch = await resolveChannelById(channelId)
    if (ch) return ch
  }
  const cfg = getCrmCampaignsConfig()
  if (cfg.defaultChannelId) {
    const def = await resolveChannelById(cfg.defaultChannelId)
    if (def) return def
  }
  const all = loadCrmChannels()
  if (all.length > 0) return all[0]
  throw new Error('No emailCrm channel configured for outreach sending')
}

export function listAvailableOutreachChannels(): Array<{ id: string; name: string; fromEmail: string }> {
  return loadCrmChannels().map((c) => ({
    id: c.id,
    name: c.name,
    fromEmail: c.config.smtp.from || c.config.smtp.auth.user || c.config.user,
  }))
}

/**
 * Clean 1:1 SMTP sender over ring-config emailCrm.channels[].
 * - Exact subject (never prepends Re:)
 * - multipart/alternative: plain text + minimal linkless <p>/<br> HTML
 * - No List-Unsubscribe or Precedence: bulk headers
 * - Returns RFC 5322 Message-ID
 */
export async function sendSingleOutreachMessage(
  msg: CrmProspectMessage
): Promise<{ messageId: string; fromEmail: string; channelId: string }> {
  const guard = checkLinklessGuardrails({
    recipientEmail: msg.recipientEmail,
    subject: msg.subject,
    body: msg.body,
    linklessHtml: msg.linklessHtml,
  })
  if (guard.errors.length > 0) {
    throw new Error(guard.errors.map((e) => e.message).join(' '))
  }

  const channel = await resolveOutreachChannel(msg.channelId)
  const smtp = channel.config.smtp
  if (!smtp.host || !smtp.auth.user || !smtp.auth.pass) {
    throw new Error(`SMTP credentials incomplete for channel "${channel.id}"`)
  }

  const fromEmail = msg.fromEmail || smtp.from || smtp.auth.user
  const transporter = nodemailer.createTransport({
    host: smtp.host,
    port: smtp.port,
    secure: smtp.secure,
    auth: {
      user: smtp.auth.user,
      pass: smtp.auth.pass,
    },
    tls: {
      rejectUnauthorized: channel.config.tlsRejectUnauthorized,
    },
  })

  const info = await transporter.sendMail({
    from: formatFromHeader(msg.fromDisplayName, fromEmail),
    to: msg.recipientEmail!.trim(),
    subject: msg.subject.trim(),
    text: msg.body,
    html: renderLinklessHtml(msg.body),
  })

  return {
    messageId: info.messageId || '',
    fromEmail,
    channelId: channel.id,
  }
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

/**
 * Human-confirmed batch sender.
 * Sends ONLY rows whose current status is 'queued', transitioning atomically:
 *   queued -> sending -> sent | failed
 * Paces 3 to 4 seconds between sends (configurable via crmCampaigns.batchPaceMs).
 */
export async function sendQueuedOutreachBatch(options: {
  ids: string[]
  actorId: string
  paceMs?: number
  store?: CrmCampaignsStore
  sender?: typeof sendSingleOutreachMessage
}): Promise<OutreachBatchResult> {
  const store = options.store ?? getCrmCampaignsStore()
  const sender = options.sender ?? sendSingleOutreachMessage
  const paceMs = options.paceMs ?? getCrmCampaignsConfig().batchPaceMs

  const results: OutreachSendResult[] = []
  let sent = 0
  let failed = 0
  let skipped = 0

  for (let i = 0; i < options.ids.length; i++) {
    const id = options.ids[i]
    const msg = await store.getMessage(id)
    if (!msg || msg.status !== 'queued') {
      skipped++
      results.push({
        id,
        status: 'skipped',
        error: msg ? `Row status is "${msg.status}", expected "queued"` : 'Message not found',
      })
      continue
    }

    const nowStart = new Date().toISOString()
    await store.saveMessage({
      ...msg,
      status: 'sending',
      updatedBy: options.actorId,
      updatedAt: nowStart,
    })

    try {
      const sentInfo = await sender(msg)
      const nowDone = new Date().toISOString()
      await store.saveMessage({
        ...msg,
        status: 'sent',
        deliveryMode: 'smtp_sent',
        channelId: sentInfo.channelId,
        fromEmail: sentInfo.fromEmail,
        messageId: sentInfo.messageId || msg.messageId,
        sentAt: nowDone,
        error: undefined,
        updatedBy: options.actorId,
        updatedAt: nowDone,
      })

      // Update linked prospect status to contacted if still new/prepared
      if (msg.prospectId) {
        const prospect = await store.getProspect(msg.prospectId)
        if (prospect && prospect.status !== 'deleted') {
          const nextStatus =
            prospect.status === 'new' || prospect.status === 'prepared'
              ? 'contacted'
              : prospect.status
          const nextStageByPool = { ...(prospect.stageByPool || {}) }
          if (msg.poolId && (!nextStageByPool[msg.poolId] || nextStageByPool[msg.poolId] === 'new' || nextStageByPool[msg.poolId] === 'prepared')) {
            nextStageByPool[msg.poolId] = 'contacted'
          }
          await store.saveProspect({
            ...prospect,
            status: nextStatus,
            stageByPool: nextStageByPool,
            lastContactedAt: nowDone,
            totalMessages: (prospect.totalMessages || 0) + 1,
            updatedAt: nowDone,
          })
        }
      }

      sent++
      results.push({ id, status: 'sent', messageId: sentInfo.messageId })
    } catch (err) {
      const errMsg = err instanceof Error ? err.message : String(err)
      await store.saveMessage({
        ...msg,
        status: 'failed',
        error: errMsg,
        updatedBy: options.actorId,
        updatedAt: new Date().toISOString(),
      })
      failed++
      results.push({ id, status: 'failed', error: errMsg })
    }

    if (i < options.ids.length - 1 && paceMs > 0) {
      await sleep(paceMs)
    }
  }

  return { sent, failed, skipped, results }
}
