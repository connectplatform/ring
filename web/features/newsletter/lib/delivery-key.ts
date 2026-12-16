import type { NewsletterChannel } from '../types'

/** Idempotency key and delivery row id: <campaignId>:<channel>:<subscriberId>. */
export function deliveryKey(campaignId: string, channel: NewsletterChannel, subscriberId: string): string {
  if (!campaignId || !subscriberId) throw new Error('deliveryKey needs campaignId and subscriberId')
  return campaignId + ':' + channel + ':' + subscriberId
}
