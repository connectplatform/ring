import { getEmailDraftService } from '@/features/email-crm/pipeline/drafts/draft-service'
import { narrowChannelId, scopeFilter } from '@/features/email-crm/lib/crm-scope'
import { withMcpGuard } from '@/app/api/mcp/v1/_lib/guard'
import { mcpOk } from '@/app/api/mcp/v1/_lib/respond'
import { queryInt, queryString } from '@/app/api/mcp/v1/_lib/query'
import { EMAIL_READ_SCOPED, mcpCrmScope, platformChannelIdsForLabel } from '@/app/api/mcp/v1/email/_scope'

function queryLimit(request: Parameters<typeof queryInt>[0], fallback = 100, max = 200): number {
  const value = queryInt(request, 'limit', fallback) ?? fallback
  if (value < 1) return fallback
  return Math.min(value, max)
}

/**
 * GET: pending drafts in scope. Filter by channel id (`channelId`), applied in SQL
 * on the draft's own owner and channel stamps (no fetch-then-filter).
 */
export const GET = withMcpGuard(async (request, actor) => {
  const scope = mcpCrmScope(actor)
  const channelId = narrowChannelId(scope, queryString(request, 'channelId'))
  if (channelId === null) return mcpOk({ items: [], total: 0 })
  const legacyChannelIds =
    scope.kind === 'platform' && !channelId
      ? platformChannelIdsForLabel(queryString(request, 'sourceChannel'))
      : undefined

  const filter = scopeFilter(scope)
  const items = await getEmailDraftService().getPendingDrafts(queryLimit(request), {
    ...filter,
    ...(channelId ? { channelIds: [channelId] } : legacyChannelIds ? { channelIds: legacyChannelIds } : {}),
  })

  return mcpOk({ items, total: items.length })
}, EMAIL_READ_SCOPED)
