import type { NextRequest } from 'next/server'
import { assertKnownUserRole, UserRolesArray } from '@/features/auth/user-role'
import type { McpActor } from '@/lib/auth/mcp-actor-context'
import { isMemberMcpToken } from '@/lib/auth/mcp-key-format'

// Fetch service actor properties from environment variables or fallback to defaults
const SERVICE_ACTOR_ID =
  process.env.RING_MCP_SERVICE_USER_ID || 'ring-mcp-service'
const SERVICE_ACTOR_EMAIL =
  process.env.RING_MCP_SERVICE_USER_EMAIL || 'ring-mcp@system.local'
const SERVICE_ACTOR_NAME =
  process.env.RING_MCP_SERVICE_USER_NAME || 'Ring MCP Service'

/**
 * Retrieve allowed service tokens as an array.
 * Reads the `RING_MCP_ACCESS_KEY` env variable, splits by comma,
 * trims each token and removes empty entries.
 */
function getAllowedTokens(): string[] {
  return (process.env.RING_MCP_ACCESS_KEY || '')
    .split(',')
    .map((token) => token.trim())
    .filter(Boolean)
}

/**
 * Build a McpActor representing the service user (superadmin).
 * Env keys stay platform superadmin, unscoped.
 */
export function buildMcpServiceActor(): McpActor {
  return {
    id: SERVICE_ACTOR_ID,
    email: SERVICE_ACTOR_EMAIL,
    name: SERVICE_ACTOR_NAME,
    role: assertKnownUserRole(UserRolesArray.superadmin) as UserRolesArray,
  }
}

function bearerToken(request: NextRequest): string | null {
  const authHeader = request.headers.get('authorization')
  return authHeader?.startsWith('Bearer ') ? authHeader.slice(7).trim() || null : null
}

/**
 * Env-only check: valid RING_MCP_ACCESS_KEY token = superadmin service actor.
 * Kept for callers that cannot await. MCP routes use verifyMcpToken.
 */
export function verifyServiceToken(
  request: NextRequest
): { ok: true; actor: McpActor } | { ok: false; error: string } {
  const token = bearerToken(request)
  if (!token) {
    return { ok: false, error: 'Missing Bearer token' }
  }

  const allowed = getAllowedTokens()
  if (allowed.length === 0) {
    return { ok: false, error: 'RING_MCP_ACCESS_KEY is not configured' }
  }
  if (!allowed.includes(token)) {
    return { ok: false, error: 'Invalid service token' }
  }
  return { ok: true, actor: buildMcpServiceActor() }
}

export type McpTokenVerification =
  | { ok: true; actor: McpActor }
  | { ok: false; error: string; status: 401 | 403 }

/**
 * Env keys first (superadmin), then member-issued keys from `mcp_access_keys`
 * (sha256 lookup). A member key yields an owner-scoped actor and only works
 * while its owner keeps an active or grace-period membership.
 */
export async function verifyMcpToken(request: NextRequest): Promise<McpTokenVerification> {
  const token = bearerToken(request)
  if (!token) return { ok: false, error: 'Missing Bearer token', status: 401 }

  const allowed = getAllowedTokens()
  if (allowed.includes(token)) return { ok: true, actor: buildMcpServiceActor() }

  if (!isMemberMcpToken(token)) {
    return {
      ok: false,
      error: allowed.length === 0 ? 'RING_MCP_ACCESS_KEY is not configured' : 'Invalid service token',
      status: 401,
    }
  }

  // Fail closed (401, never 500) when member keys are unavailable on this clone,
  // e.g. before migration 058 creates mcp_access_keys.
  try {
    const { resolveMemberMcpActor } = await import('@/features/email-crm/services/mcp-key-service')
    return await resolveMemberMcpActor(token)
  } catch {
    return { ok: false, error: 'Invalid service token', status: 401 }
  }
}
