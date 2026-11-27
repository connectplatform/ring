import 'server-only'

import { NextResponse } from 'next/server'
import { isRecordInScope, type CrmScope } from '@/features/email-crm/lib/crm-scope'
import { EmailThreadService } from '@/features/email-crm/services/email-thread-service'
import { getEmailDraftService } from '@/features/email-crm/pipeline/drafts/draft-service'
import { getEmailTaskService } from '@/features/email-crm/pipeline/crm/task-service'
import { ChannelInputError } from '@/features/email-crm/services/crm-channel-service'
import { MailHostRejectedError } from '@/features/email-crm/lib/host-guard'
import { CrmSecretKeyMissingError } from '@/features/email-crm/lib/crm-secrets'

export function crmAuthErrorResponse(result: { error: string; status: number; code?: string }) {
  return NextResponse.json(
    result.code ? { error: result.error, code: result.code } : { error: result.error },
    { status: result.status },
  )
}

/** 404 for missing AND out-of-scope ids (no id probing). */
export function crmNotFound(what = 'Not found') {
  return NextResponse.json({ error: what }, { status: 404 })
}

export async function loadThreadInScope(id: string, scope: CrmScope) {
  const thread = await EmailThreadService.getThread(id)
  return thread && isRecordInScope(thread, scope) ? thread : null
}

/**
 * A draft is in scope when its own owner stamp matches, and (for drafts made
 * before owner stamps) when its thread is in scope.
 */
export async function loadDraftInScope(id: string, scope: CrmScope) {
  const draft = await getEmailDraftService().getDraft(id)
  if (!draft) return null
  if (scope.kind === 'platform') return draft
  if (!isRecordInScope(draft, scope)) return null
  const thread = await EmailThreadService.getThread(draft.threadId)
  return thread && isRecordInScope(thread, scope) ? draft : null
}

export async function loadTaskInScope(id: string, scope: CrmScope) {
  const task = await getEmailTaskService().getTask(id)
  if (!task) return null
  if (scope.kind === 'platform') return task
  if (!isRecordInScope(task, scope)) return null
  const thread = await EmailThreadService.getThread(task.threadId)
  return thread && isRecordInScope(thread, scope) ? task : null
}

/** Map channel create/update errors to responses; rethrows unknown errors. */
export function channelErrorResponse(err: unknown) {
  if (err instanceof MailHostRejectedError) {
    return NextResponse.json({ error: err.message, code: `host_${err.code}` }, { status: 400 })
  }
  if (err instanceof ChannelInputError) {
    return NextResponse.json({ error: err.message, code: err.code }, { status: err.code === 'limit' ? 409 : 400 })
  }
  if (err instanceof CrmSecretKeyMissingError) {
    return NextResponse.json({ error: 'AI CRM is not enabled on this platform', code: 'feature_disabled' }, { status: 503 })
  }
  throw err
}

