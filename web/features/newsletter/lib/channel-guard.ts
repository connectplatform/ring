/**
 * Bulk sender guard: a channel listed in newsletter.excludedChannelIds (for example 'support')
 * can never send newsletters or digests.
 */
export class BulkSenderExcludedError extends Error {
  readonly code = 'bulk_sender_excluded'
  constructor(channelId: string) {
    super('Channel "' + channelId + '" is excluded from bulk newsletter sends')
    this.name = 'BulkSenderExcludedError'
  }
}

export function isBulkSenderAllowed(channelId: string | null | undefined, excludedChannelIds: string[]): boolean {
  const id = String(channelId ?? '').trim().toLowerCase()
  if (!id) return false
  return !excludedChannelIds.some((x) => String(x).trim().toLowerCase() === id)
}

export function assertBulkSenderAllowed(channelId: string | null | undefined, excludedChannelIds: string[]): void {
  if (!isBulkSenderAllowed(channelId, excludedChannelIds)) {
    throw new BulkSenderExcludedError(String(channelId ?? ''))
  }
}
