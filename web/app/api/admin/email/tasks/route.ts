import { NextRequest, NextResponse, connection } from 'next/server'
import { requireCrmScope } from '@/features/email-crm/lib/admin-auth'
import { crmAuthErrorResponse, crmNotFound, loadThreadInScope } from '@/features/email-crm/lib/crm-route-helpers'
import { scopeFilter } from '@/features/email-crm/lib/crm-scope'
import { getEmailTaskService } from '@/features/email-crm/pipeline/crm/task-service'
import { EmailThreadService } from '@/features/email-crm/services/email-thread-service'

/** GET: tasks in the caller's scope; owner and status filters run in SQL. */
export async function GET(req: NextRequest) {
  await connection()
  const authResult = await requireCrmScope()
  if ('error' in authResult) return crmAuthErrorResponse(authResult)
  const filter = scopeFilter(authResult.scope)

  const url = new URL(req.url)
  const status = url.searchParams.get('status')
  const chip = url.searchParams.get('chip')
  const taskTypeParam = url.searchParams.get('taskType')

  const chipTaskType =
    chip === 'unsubscribe'
      ? 'unsubscribe_pending'
      : taskTypeParam || undefined

  let tasks = await getEmailTaskService().searchTasks({
    ...filter,
    status: status ? (status as never) : undefined,
    taskType: (chipTaskType as never) || undefined,
    limit: chip === 'lead' || chip === 'osint' ? 500 : 100,
  })

  // Lead/OSINT chips follow thread routeFlag, not only crm-ops triggerReason.
  if (chip === 'lead' || chip === 'osint') {
    const routeFlag = chip === 'lead' ? 'crm_email_lead' : 'spam_osint_queue'
    const threads = await EmailThreadService.listThreads({ ...filter, routeFlag, limit: 500 })
    const ids = new Set(threads.map((t) => t.id))
    tasks = tasks.filter((t) => ids.has(t.threadId)).slice(0, 100)
  }

  return NextResponse.json({ tasks })
}

/** POST: create a task on a thread in scope; owner and channel come from the thread. */
export async function POST(req: NextRequest) {
  await connection()
  const authResult = await requireCrmScope()
  if ('error' in authResult) return crmAuthErrorResponse(authResult)

  const body = await req.json().catch(() => null)
  if (!body?.threadId || !body?.title || !body?.taskType) {
    return NextResponse.json({ error: 'threadId, title, taskType required' }, { status: 400 })
  }

  const thread = await loadThreadInScope(String(body.threadId), authResult.scope)
  if (!thread) return crmNotFound('Thread not found')

  const task = await getEmailTaskService().createTask({
    threadId: thread.id,
    messageId: body.messageId,
    title: String(body.title).slice(0, 300),
    description: typeof body.description === 'string' ? body.description.slice(0, 4000) : undefined,
    taskType: body.taskType,
    dueDate: body.dueDate ? new Date(body.dueDate) : undefined,
    dueDays: typeof body.dueDays === 'number' ? body.dueDays : undefined,
    assignedTo: thread.ownerUserId ? thread.ownerUserId : body.assignedTo,
    priority: body.priority,
    ownerUserId: thread.ownerUserId ?? null,
    channelId: thread.channelId ?? null,
  })

  return NextResponse.json({ task })
}
