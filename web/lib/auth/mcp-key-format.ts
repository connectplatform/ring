/**
 * Member-issued ring-mcp key format (pure).
 * Token: `rmk_<prefix8>_<secret>`; only sha256(token) is stored.
 */

import { createHash, randomBytes } from 'crypto'

export const MEMBER_MCP_KEY_PREFIX = 'rmk_'

export const MCP_KEY_SCOPES = ['email:read', 'email:draft', 'store:vendor'] as const
export type McpKeyScope = (typeof MCP_KEY_SCOPES)[number]

export function hashMcpToken(token: string): string {
  return createHash('sha256').update(token, 'utf8').digest('hex')
}

export function isMemberMcpToken(token: string | null | undefined): boolean {
  return typeof token === 'string' && /^rmk_[a-z0-9]{8}_[A-Za-z0-9_-]{32,}$/.test(token)
}

export function generateMemberMcpToken(): { token: string; prefix: string; keyHash: string } {
  const prefix = randomBytes(6).toString('hex').slice(0, 8)
  const secret = randomBytes(32).toString('base64url')
  const token = `${MEMBER_MCP_KEY_PREFIX}${prefix}_${secret}`
  return { token, prefix: `${MEMBER_MCP_KEY_PREFIX}${prefix}`, keyHash: hashMcpToken(token) }
}

export function normalizeMcpKeyScopes(raw: unknown): McpKeyScope[] {
  const list = Array.isArray(raw) ? raw : []
  const out = new Set<McpKeyScope>()
  for (const s of list) {
    if ((MCP_KEY_SCOPES as readonly string[]).includes(String(s))) out.add(s as McpKeyScope)
  }
  if (out.size === 0) out.add('email:read')
  return [...out]
}
