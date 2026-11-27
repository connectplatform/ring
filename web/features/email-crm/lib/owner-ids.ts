/**
 * Owner-namespaced ids for member CRM rows (pure).
 *
 * Platform rows keep their historic ids. Member rows are prefixed so the same
 * Message-ID or sender seen by two owners never merges into one row.
 */

import { createHash } from 'crypto'

export const MEMBER_ID_PREFIX = 'own:'

function shortHash(value: string, length = 16): string {
  return createHash('sha256').update(value).digest('hex').slice(0, length)
}

/** Owner fragment used in contact ids (stable, not reversible to the user id). */
export function ownerShort(ownerUserId: string): string {
  return shortHash(`owner:${ownerUserId}`, 10)
}

/** Contact id: `contact_<hash>` for platform, `contact_<owner>_<hash>` for members. */
export function contactIdFor(email: string, ownerUserId?: string | null): string {
  const normalized = email.toLowerCase().trim()
  const hash = shortHash(normalized)
  return ownerUserId ? `contact_${ownerShort(ownerUserId)}_${hash}` : `contact_${hash}`
}

export function memberChannelPrefix(channelId: string): string {
  return `${MEMBER_ID_PREFIX}${channelId}:`
}

/**
 * Thread id for an inbound mail.
 * - Platform channel: raw id, but a member-shaped marker is never trusted.
 * - Member channel: the id is always inside `own:<channelId>:`. A marker that
 *   already carries this channel's prefix is kept; any other value is wrapped,
 *   so a forged marker cannot write into another owner's thread.
 */
export function namespaceThreadId(
  rawThreadId: string,
  channel: { channelId?: string | null; ownerUserId?: string | null },
): string {
  const raw = String(rawThreadId || '').trim()
  if (!channel.ownerUserId || !channel.channelId) {
    if (raw.startsWith(MEMBER_ID_PREFIX)) return `platform:${raw.slice(MEMBER_ID_PREFIX.length)}`
    return raw
  }
  const prefix = memberChannelPrefix(channel.channelId)
  if (raw.startsWith(prefix)) return raw
  return `${prefix}${raw}`
}

/** email_messages doc id. Member copies of the same Message-ID get their own row. */
export function messageDocIdFor(
  messageId: string,
  channel: { channelId?: string | null; ownerUserId?: string | null },
): string {
  if (!channel.ownerUserId || !channel.channelId) return messageId
  return `${memberChannelPrefix(channel.channelId)}${messageId}`
}
