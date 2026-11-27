import 'server-only'

import { logger } from '@/lib/logger'
import type { ResolvedCrmChannel } from '@/features/email-crm/pipeline/imap/config'
import {
  CrmChannelService,
  memberChannelsEnabled,
  toResolvedMemberChannel,
} from '@/features/email-crm/services/crm-channel-service'
import { getMembershipEntitlementByUserId } from '@/features/membership/services/membership-entitlement'

/** Per cron run cap for member mailboxes; oldest lastPollAt first (rotation). */
function memberChannelsPerRun(): number {
  const n = Number(process.env.EMAIL_CRM_MEMBER_CHANNELS_PER_RUN)
  return Number.isInteger(n) && n > 0 ? n : 10
}

export async function loadActiveMemberChannels(): Promise<ResolvedCrmChannel[]> {
  if (!memberChannelsEnabled()) return []
  const rows = await CrmChannelService.listEnabled()
  rows.sort((a, b) => String(a.status?.lastPollAt || '').localeCompare(String(b.status?.lastPollAt || '')))
  const out: ResolvedCrmChannel[] = []
  for (const row of rows) {
    if (out.length >= memberChannelsPerRun()) break
    if (!row.secretsEnc?.imapPassword) continue
    const entitlement = await getMembershipEntitlementByUserId(row.ownerUserId)
    if (!entitlement.entitled) {
      // Lapsed membership: pause processing, keep the data.
      continue
    }
    try {
      out.push(toResolvedMemberChannel(row.id, row))
    } catch (err) {
      logger.error('[MemberChannelRuntime] Channel decrypt failed', {
        channelId: row.id,
        error: (err as Error).message,
      })
    }
  }
  return out
}

export async function resolveMemberChannelById(channelId: string): Promise<ResolvedCrmChannel | null> {
  const row = await CrmChannelService.get(channelId)
  if (!row || !row.enabled) return null
  try {
    return toResolvedMemberChannel(row.id, row)
  } catch (err) {
    logger.error('[MemberChannelRuntime] Channel decrypt failed', {
      channelId,
      error: (err as Error).message,
    })
    return null
  }
}
