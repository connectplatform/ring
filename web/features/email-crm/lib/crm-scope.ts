/**
 * Email CRM owner scope (pure).
 *
 * - `platform`: platform admin or env ring-mcp key. Sees every row, including
 *   platform-owned rows (no ownerUserId).
 * - `owner`: one member. Sees only rows stamped with its ownerUserId, and when
 *   channelIds is set, only rows on those channels.
 *
 * Out-of-scope reads answer 404 (not 403) so ids cannot be probed.
 */

export type CrmScope =
  | { kind: 'platform' }
  | { kind: 'owner'; ownerUserId: string; channelIds?: string[] }

export interface OwnedCrmRecord {
  ownerUserId?: string | null
  channelId?: string | null
}

export const PLATFORM_SCOPE: CrmScope = Object.freeze({ kind: 'platform' }) as CrmScope

export function ownerScope(ownerUserId: string, channelIds?: string[] | null): CrmScope {
  const ids = (channelIds ?? []).filter(Boolean)
  return ids.length > 0
    ? { kind: 'owner', ownerUserId, channelIds: ids }
    : { kind: 'owner', ownerUserId }
}

export function isRecordInScope(
  record: OwnedCrmRecord | null | undefined,
  scope: CrmScope,
): boolean {
  if (!record) return false
  if (scope.kind === 'platform') return true
  if (!record.ownerUserId || record.ownerUserId !== scope.ownerUserId) return false
  if (scope.channelIds && scope.channelIds.length > 0) {
    return Boolean(record.channelId && scope.channelIds.includes(record.channelId))
  }
  return true
}

/** Filter object for service list calls. Platform scope adds nothing. */
export interface CrmScopeFilter {
  ownerUserId?: string
  channelIds?: string[]
}

export function scopeFilter(scope: CrmScope): CrmScopeFilter {
  if (scope.kind === 'platform') return {}
  return scope.channelIds && scope.channelIds.length > 0
    ? { ownerUserId: scope.ownerUserId, channelIds: [...scope.channelIds] }
    : { ownerUserId: scope.ownerUserId }
}

/**
 * Narrow a requested channel id to the scope. Returns:
 * - `undefined` when no channel was requested,
 * - the id when allowed,
 * - `null` when it is outside the scope (caller answers with an empty list).
 */
export function narrowChannelId(
  scope: CrmScope,
  requested: string | null | undefined,
): string | null | undefined {
  if (!requested) return undefined
  if (scope.kind === 'platform') return requested
  if (scope.channelIds && scope.channelIds.length > 0 && !scope.channelIds.includes(requested)) {
    return null
  }
  return requested
}

/** DB filters for JSONB CRM collections (`data->>'ownerUserId'`, `data->>'channelId'`). */
export function scopeDbFilters(
  filter: CrmScopeFilter & { channelId?: string },
): Array<{ field: string; operator: '=' | 'in'; value: string | string[] }> {
  const out: Array<{ field: string; operator: '=' | 'in'; value: string | string[] }> = []
  if (filter.ownerUserId) out.push({ field: 'ownerUserId', operator: '=', value: filter.ownerUserId })
  if (filter.channelId) {
    out.push({ field: 'channelId', operator: '=', value: filter.channelId })
  } else if (filter.channelIds && filter.channelIds.length > 0) {
    out.push({ field: 'channelId', operator: 'in', value: filter.channelIds })
  }
  return out
}
