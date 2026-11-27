import { EmailThreadService, type EmailThreadStatus } from '@/features/email-crm/services/email-thread-service'
import { narrowChannelId, scopeFilter } from '@/features/email-crm/lib/crm-scope'
import { withMcpGuard } from '@/app/api/mcp/v1/_lib/guard'
import { mcpOk } from '@/app/api/mcp/v1/_lib/respond'
import { queryInt, queryString } from '@/app/api/mcp/v1/_lib/query'
import { EMAIL_READ_SCOPED, mcpCrmScope } from '@/app/api/mcp/v1/email/_scope'

const THREAD_STATUSES = new Set<EmailThreadStatus>(['new', 'ongoing', 'waiting', 'resolved'])
const ROUTE_FLAGS = new Set(['crm_email_lead', 'spam_osint_queue'])

function queryLimit(request: Parameters<typeof queryInt>[0], fallback = 100, max = 200): number {
  const value = queryInt(request, 'limit', fallback) ?? fallback
  if (value < 1) return fallback
  return Math.min(value, max)
}

/**
 * GET: threads in scope with leadScore.
 * Query: status, routeFlag, channelId, minLeadScore (0-100), sort=leadScore, limit.
 */
export const GET = withMcpGuard(async (request, actor) => {
  const statusRaw = queryString(request, 'status')
  const status =
    statusRaw && THREAD_STATUSES.has(statusRaw as EmailThreadStatus)
      ? (statusRaw as EmailThreadStatus)
      : undefined

  const routeFlagRaw = queryString(request, 'routeFlag')
  const routeFlag =
    routeFlagRaw && ROUTE_FLAGS.has(routeFlagRaw) ? routeFlagRaw : undefined

  const scope = mcpCrmScope(actor)
  const channelId = narrowChannelId(scope, queryString(request, 'channelId'))
  if (channelId === null) return mcpOk({ items: [], total: 0 })

  const minLeadScore = queryInt(request, 'minLeadScore', 0) ?? 0

  const items = await EmailThreadService.listThreads({
    ...scopeFilter(scope),
    status,
    // sourceChannel is a display label; platform keys may still use it.
    sourceChannel: scope.kind === 'platform' ? queryString(request, 'sourceChannel') : undefined,
    channelId,
    routeFlag,
    minLeadScore: minLeadScore > 0 ? Math.min(minLeadScore, 100) : undefined,
    orderByLeadScore: queryString(request, 'sort') === 'leadScore',
    limit: queryLimit(request),
  })

  return mcpOk({ items, total: items.length })
}, EMAIL_READ_SCOPED)
