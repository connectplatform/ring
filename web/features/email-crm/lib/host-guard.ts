/**
 * SSRF guard for member-entered IMAP / SMTP hosts.
 *
 * Rejects private, loopback, link-local, CGNAT, multicast and cluster-internal
 * targets, single-label names (resolved through the cluster DNS search path),
 * and non-mail ports. Resolves DNS and rejects when ANY address is private.
 * Run it before every connect (save, test connection, each poll, each send).
 */

import { lookup as dnsLookup } from 'node:dns/promises'
import { isIP } from 'node:net'
import { isPrivateAddress, type LookupAll } from '@/features/email-crm/lib/unsubscribe-rfc8058'

export const IMAP_ALLOWED_PORTS = [993, 143] as const
export const SMTP_ALLOWED_PORTS = [465, 587] as const

const BLOCKED_SUFFIXES = [
  '.local',
  '.localhost',
  '.localdomain',
  '.internal',
  '.svc',
  '.cluster.local',
  '.home.arpa',
  '.lan',
  '.intranet',
  '.corp',
]

export class MailHostRejectedError extends Error {
  constructor(public readonly code: string, message: string) {
    super(message)
    this.name = 'MailHostRejectedError'
  }
}

function normalizeHost(host: string): string {
  return String(host || '').trim().toLowerCase().replace(/\.$/, '')
}

function extraBlockedSuffixes(): string[] {
  return (process.env.EMAIL_CRM_BLOCKED_HOST_SUFFIXES || '')
    .split(',')
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean)
    .map((s) => (s.startsWith('.') ? s : `.${s}`))
}

/** Synchronous shape checks (no DNS). Throws MailHostRejectedError. */
export function assertMailHostShape(host: string, port: number, kind: 'imap' | 'smtp'): string {
  const allowed: readonly number[] = kind === 'imap' ? IMAP_ALLOWED_PORTS : SMTP_ALLOWED_PORTS
  if (!Number.isInteger(port) || !allowed.includes(port)) {
    throw new MailHostRejectedError('port', `${kind.toUpperCase()} port must be one of ${allowed.join(', ')}`)
  }
  const h = normalizeHost(host.replace(/^\[|\]$/g, ''))
  if (!h || h.length > 253) throw new MailHostRejectedError('host', 'Host is required')
  if (isIP(h)) {
    if (isPrivateAddress(h)) throw new MailHostRejectedError('private', 'Private or internal address is not allowed')
    return h
  }
  if (!/^[a-z0-9.-]+$/.test(h)) throw new MailHostRejectedError('host', 'Host name is invalid')
  if (h === 'localhost' || !h.includes('.')) {
    throw new MailHostRejectedError('internal', 'Internal host name is not allowed')
  }
  const suffixes = [...BLOCKED_SUFFIXES, ...extraBlockedSuffixes()]
  if (suffixes.some((suffix) => h.endsWith(suffix))) {
    throw new MailHostRejectedError('internal', 'Internal host name is not allowed')
  }
  return h
}

/** Shape checks plus DNS: every resolved address must be public. */
export async function assertMailHostAllowed(
  host: string,
  port: number,
  kind: 'imap' | 'smtp',
  options: { lookup?: LookupAll } = {},
): Promise<void> {
  const h = assertMailHostShape(host, port, kind)
  if (isIP(h)) return
  const lookup: LookupAll = options.lookup ?? dnsLookup
  let addresses: Array<{ address: string; family: number }>
  try {
    addresses = await lookup(h, { all: true, verbatim: true })
  } catch {
    throw new MailHostRejectedError('dns', 'Host name does not resolve')
  }
  if (addresses.length === 0 || addresses.some((a) => isPrivateAddress(a.address))) {
    throw new MailHostRejectedError('private', 'Host resolves to a private or internal address')
  }
}
