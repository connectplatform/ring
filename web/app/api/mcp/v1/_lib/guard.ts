import type { NextRequest } from 'next/server'
import { verifyMcpToken } from '@/lib/auth/service-token'
import { runWithMcpActor, type McpActor } from '@/lib/auth/mcp-actor-context'
import { mcpError } from '@/app/api/mcp/v1/_lib/respond'

// RouteContext type expects a promise that resolves to a params object
type RouteContext = { params: Promise<Record<string, string>> }

export type McpRouteHandler = (
  request: NextRequest,
  actor: McpActor,
  context?: RouteContext
) => Promise<Response>

export interface McpGuardOptions {
  /**
   * Scopes a member-issued (scoped) key must hold to call this route.
   * Omit it and scoped keys get 403: default deny. Only email CRM routes opt in.
   */
  allowScoped?: string[]
}

/** Default-deny decision for scoped actors (exported for tests). */
export function scopedActorDenial(actor: McpActor, options?: McpGuardOptions): string | null {
  if (!actor.scope) return null
  const required = options?.allowScoped
  if (!required || required.length === 0) {
    return 'This key is limited to email CRM routes'
  }
  const missing = required.filter((scope) => !actor.scope!.scopes.includes(scope))
  if (missing.length > 0) return `This key lacks scope: ${missing.join(', ')}`
  return null
}

// HOC: requires a valid ring-mcp key and binds the actor for the request.
export function withMcpGuard(handler: McpRouteHandler, options?: McpGuardOptions) {
  return async (request: NextRequest, context?: RouteContext) => {
    const verified = await verifyMcpToken(request)
    if (verified.ok === false) {
      return mcpError(verified.error, verified.status)
    }

    const denial = scopedActorDenial(verified.actor, options)
    if (denial) return mcpError(denial, 403)

    try {
      return await runWithMcpActor(
        verified.actor,
        () => handler(request, verified.actor, context)
      )
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      return mcpError(message, 500)
    }
  }
}
