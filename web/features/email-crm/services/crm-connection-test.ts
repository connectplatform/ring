import 'server-only'

import Imap from 'imap'
import nodemailer from 'nodemailer'
import type { ResolvedCrmChannel } from '@/features/email-crm/pipeline/imap/config'
import { assertMailHostAllowed } from '@/features/email-crm/lib/host-guard'

export type ConnectionCheck = { ok: boolean; error?: string }

const TIMEOUT_MS = 15_000

function shortError(err: unknown): string {
  const msg = err instanceof Error ? err.message : String(err)
  // Never echo credentials; IMAP/SMTP errors do not carry them, but clip anyway.
  return msg.replace(/\s+/g, ' ').slice(0, 200)
}

async function checkImap(channel: ResolvedCrmChannel): Promise<ConnectionCheck> {
  const c = channel.config
  try {
    await assertMailHostAllowed(c.host, c.port, 'imap')
  } catch (err) {
    return { ok: false, error: shortError(err) }
  }
  return new Promise<ConnectionCheck>((resolve) => {
    let settled = false
    const done = (result: ConnectionCheck) => {
      if (settled) return
      settled = true
      try {
        imap.end()
      } catch {
        /* ignore */
      }
      resolve(result)
    }
    const imap = new Imap({
      user: c.user,
      password: c.password,
      host: c.host,
      port: c.port,
      tls: c.tls,
      tlsOptions: { rejectUnauthorized: true, servername: c.host },
      connTimeout: TIMEOUT_MS,
      authTimeout: TIMEOUT_MS,
    })
    const timer = setTimeout(() => done({ ok: false, error: 'IMAP timeout' }), TIMEOUT_MS + 2_000)
    imap.once('ready', () => {
      imap.openBox(c.mailbox || 'INBOX', true, (err) => {
        clearTimeout(timer)
        done(err ? { ok: false, error: shortError(err) } : { ok: true })
      })
    })
    imap.once('error', (err: unknown) => {
      clearTimeout(timer)
      done({ ok: false, error: shortError(err) })
    })
    imap.connect()
  })
}

async function checkSmtp(channel: ResolvedCrmChannel): Promise<ConnectionCheck> {
  const s = channel.config.smtp
  try {
    await assertMailHostAllowed(s.host, s.port, 'smtp')
    const transport = nodemailer.createTransport({
      host: s.host,
      port: s.port,
      secure: s.secure,
      auth: { user: s.auth.user, pass: s.auth.pass },
      connectionTimeout: TIMEOUT_MS,
      greetingTimeout: TIMEOUT_MS,
      socketTimeout: TIMEOUT_MS,
    })
    await transport.verify()
    transport.close()
    return { ok: true }
  } catch (err) {
    return { ok: false, error: shortError(err) }
  }
}

/** Test a member mailbox. Hosts are SSRF-checked before any socket opens. */
export async function testMemberChannelConnection(
  channel: ResolvedCrmChannel,
): Promise<{ imap: ConnectionCheck; smtp: ConnectionCheck }> {
  const [imap, smtp] = await Promise.all([checkImap(channel), checkSmtp(channel)])
  return { imap, smtp }
}
