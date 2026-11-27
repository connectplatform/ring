import type { McpActor } from '@/lib/auth/mcp-actor-context'
import { loadCrmChannels } from '@/features/email-crm/pipeline/imap/config'
import { ownerScope, PLATFORM_SCOPE, type CrmScope } from '@/features/email-crm/lib/crm-scope'

/** Scope for an MCP actor: env keys = platform, member keys = their owner (and channels). */
export function mcpCrmScope(actor: McpActor): CrmScope {
  if (!actor.scope) return PLATFORM_SCOPE
  return ownerScope(actor.scope.ownerUserId, actor.scope.channelIds)
}

/** Every email MCP route opts in with read scope; other MCP routes deny scoped keys. */
export const EMAIL_READ_SCOPED = { allowScoped: ['email:read'] }

/**
 * Back-compat for platform keys: `sourceChannel` (display label) maps to the
 * ring-config channel ids with that name or id, so filtering stays in SQL.
 */
export function platformChannelIdsForLabel(label: string | undefined): string[] | undefined {
  if (!label) return undefined
  const ids = loadCrmChannels()
    .filter((c) => c.name === label || c.id === label)
    .map((c) => c.id)
  return ids.length > 0 ? ids : [label]
}
