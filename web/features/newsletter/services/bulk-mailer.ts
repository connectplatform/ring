/**
 * Pooled per-mailbox SMTP bulk sender for newsletters.
 * - Sender = emailCrm.channels[] by id (password env CRM_CHANNEL_<ID>_PASSWORD via loadCrmChannels).
 * - One pooled transporter per channel (not per message like the CRM reply sender).
 * - Subject is sent as-is (never a "Re:" prefix), no CRM thread marker.
 * - newsletter.excludedChannelIds (for example 'support') can never send.
 * - RFC 8058 List-Unsubscribe + List-Unsubscribe-Post headers, Precedence: bulk.
 */
import { assertBulkSenderAllowed } from '../lib/channel-guard'

export interface BulkSmtpConfig {
  host: string
  port: number
  secure: boolean
  auth: { user: string; pass: string }
  from?: string
}

export interface BulkMailMessage {
  to: string
  subject: string
  html: string
  text: string
  listUnsubscribeUrl: string
  /** Optional idempotency hint stored as X-Ring-Newsletter header. */
  deliveryId?: string
}

export interface BulkTransport {
  sendMail(m: Record<string, unknown>): Promise<{ messageId?: string }>
  close?: () => void
}

export interface BulkMailerDeps {
  resolveSmtp: (channelId: string) => BulkSmtpConfig | null
  createTransport: (smtp: BulkSmtpConfig, emailsPerSecond: number) => BulkTransport
  excludedChannelIds: string[]
  emailsPerSecond: number
}

export function buildBulkHeaders(m: BulkMailMessage): Record<string, string> {
  const h: Record<string, string> = {
    'List-Unsubscribe': '<' + m.listUnsubscribeUrl + '>',
    'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
    Precedence: 'bulk',
    'Auto-Submitted': 'auto-generated',
  }
  if (m.deliveryId) h['X-Ring-Newsletter'] = m.deliveryId
  return h
}

export function createBulkMailer(deps: BulkMailerDeps) {
  const pools = new Map<string, BulkTransport>()

  function transportFor(channelId: string): { t: BulkTransport; from: string } {
    assertBulkSenderAllowed(channelId, deps.excludedChannelIds)
    const smtp = deps.resolveSmtp(channelId)
    if (!smtp?.host || !smtp.auth?.user || !smtp.auth?.pass) {
      throw new Error('Newsletter sender channel "' + channelId + '" has no SMTP credentials')
    }
    let t = pools.get(channelId)
    if (!t) {
      t = deps.createTransport(smtp, deps.emailsPerSecond)
      pools.set(channelId, t)
    }
    return { t, from: smtp.from || smtp.auth.user }
  }

  return {
    async send(channelId: string, m: BulkMailMessage): Promise<{ messageId: string }> {
      const { t, from } = transportFor(channelId)
      const r = await t.sendMail({
        from,
        to: m.to,
        subject: m.subject,
        text: m.text,
        html: m.html,
        headers: buildBulkHeaders(m),
      })
      return { messageId: r.messageId || 'nl_' + Date.now() }
    },
    /** Throws BulkSenderExcludedError / missing-credentials before any send. */
    check(channelId: string): void {
      transportFor(channelId)
    },
    close(): void {
      for (const t of pools.values()) t.close?.()
      pools.clear()
    },
  }
}

export type BulkMailer = ReturnType<typeof createBulkMailer>

/** Production wiring: emailCrm channel SMTP + nodemailer pool with rate limit. */
export async function createDefaultBulkMailer(opts: { excludedChannelIds: string[]; emailsPerSecond: number }): Promise<BulkMailer> {
  const [{ loadCrmChannels }, nodemailer] = await Promise.all([
    import('@/features/email-crm/pipeline/imap/config'),
    import('nodemailer'),
  ])
  return createBulkMailer({
    excludedChannelIds: opts.excludedChannelIds,
    emailsPerSecond: opts.emailsPerSecond,
    resolveSmtp: (channelId) => {
      const ch = loadCrmChannels().find((c) => c.id === channelId && !c.ownerUserId)
      return ch ? (ch.config.smtp as BulkSmtpConfig) : null
    },
    createTransport: (smtp, eps) =>
      nodemailer.default.createTransport({
        pool: true,
        maxConnections: 2,
        rateDelta: 1000,
        rateLimit: Math.max(1, eps),
        host: smtp.host,
        port: smtp.port,
        secure: smtp.secure,
        auth: { user: smtp.auth.user, pass: smtp.auth.pass },
      }) as unknown as BulkTransport,
  })
}
