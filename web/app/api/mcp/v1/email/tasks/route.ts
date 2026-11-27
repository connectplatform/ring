import { getEmailTaskService } from '@/features/email-crm/pipeline/crm/task-service'
import type { TaskStatus, TaskType } from '@/features/email-crm/types/task'
import { narrowChannelId, scopeFilter } from '@/features/email-crm/lib/crm-scope'
import { withMcpGuard } from '@/app/api/mcp/v1/_lib/guard'
import { mcpOk } from '@/app/api/mcp/v1/_lib/respond'
import { queryInt, queryString } from '@/app/api/mcp/v1/_lib/query'
import { EMAIL_READ_SCOPED, mcpCrmScope, platformChannelIdsForLabel } from '@/app/api/mcp/v1/email/_scope'

const TASK_STATUSES = new Set<TaskStatus>(['open', 'in_progress', 'completed', 'cancelled', 'overdue'])
const TASK_TYPES = new Set<TaskType>([
  'follow_up',
  'escalation',
  'action_required',
  'review',
  'unsubscribe_pending',
])

function queryLimit(request: Parameters<typeof queryInt>[0], fallback = 100, max = 200): number {
  const value = queryInt(request, 'limit', fallback) ?? fallback
  if (value < 1) return fallback
  return Math.min(value, max)
}

/** GET: tasks in scope; owner, channel and status filter in SQL. */
export const GET = withMcpGuard(async (request, actor) => {
  const statusRaw = queryString(request, 'status')
  const status =
    statusRaw && TASK_STATUSES.has(statusRaw as TaskStatus)
      ? (statusRaw as TaskStatus)
      : undefined

  const taskTypeRaw = queryString(request, 'taskType')
  const taskType =
    taskTypeRaw && TASK_TYPES.has(taskTypeRaw as TaskType)
      ? (taskTypeRaw as TaskType)
      : undefined

  const scope = mcpCrmScope(actor)
  const channelId = narrowChannelId(scope, queryString(request, 'channelId'))
  if (channelId === null) return mcpOk({ items: [], total: 0 })
  const legacyChannelIds =
    scope.kind === 'platform' && !channelId
      ? platformChannelIdsForLabel(queryString(request, 'sourceChannel'))
      : undefined

  const items = await getEmailTaskService().searchTasks({
    ...scopeFilter(scope),
    ...(channelId ? { channelIds: [channelId] } : legacyChannelIds ? { channelIds: legacyChannelIds } : {}),
    status,
    taskType,
    limit: queryLimit(request),
  })

  return mcpOk({ items, total: items.length })
}, EMAIL_READ_SCOPED)
