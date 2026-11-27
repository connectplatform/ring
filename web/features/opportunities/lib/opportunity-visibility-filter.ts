import type { OpportunityVisibility } from '@/features/opportunities/types'
import {
  UserRolesArray,
  assertKnownUserRole,
  hasConfidentialAccess,
  isPlatformAdmin,
  parseUserRolesArray,
  resolveSessionUserRole,
} from '@/features/auth/user-role'

export interface OpportunityVisibilityContext {
  userRole: UserRolesArray
  userId?: string
  /** Entity ids the viewer may read `visibility: entity` records for. */
  entityAccessIds?: Set<string>
}

export type DbFilter = { field: string; operator: string; value: unknown }

const VISIBILITY_LADDER: Record<string, OpportunityVisibility[]> = {
  [UserRolesArray.visitor]: ['public'],
  [UserRolesArray.subscriber]: ['public', 'subscriber'],
  [UserRolesArray.member]: ['public', 'subscriber', 'member'],
}

/**
 * Returns allowed visibility values for list/search filters, or null when unrestricted.
 */
export function getAllowedVisibilityValues(
  role: string | null | undefined,
): OpportunityVisibility[] | null {
  const parsed = parseUserRolesArray(role) ?? resolveSessionUserRole(role)
  if (isPlatformAdmin(parsed as UserRolesArray) || parsed === UserRolesArray.confidential) {
    return null
  }
  return VISIBILITY_LADDER[parsed as UserRolesArray] ?? ['public']
}

/** Build DB where filters for opportunity list/search by role. */
export function buildOpportunityVisibilityFilters(
  role: string | null | undefined,
): DbFilter[] {
  const filters: DbFilter[] = []
  const allowed = getAllowedVisibilityValues(role)
  const parsed = parseUserRolesArray(role) ?? resolveSessionUserRole(role) ?? UserRolesArray.visitor

  if (allowed) {
    filters.push({ field: 'visibility', operator: 'in', value: allowed })
  }

  if (!hasConfidentialAccess(parsed)) {
    filters.push({ field: 'isConfidential', operator: '==', value: false })
  }

  return filters
}

/**
 * Lifecycle statuses only the owner (and platform admins) may read.
 * A missing status normalizes to `draft` (see lifecycle-status.ts), so it is hidden too.
 */
export const OWNER_ONLY_OPPORTUNITY_STATUSES = ['draft', 'archived'] as const

export function isOwnerOnlyOpportunityStatus(status: unknown): boolean {
  if (typeof status !== 'string' || status.trim() === '') return true
  return (OWNER_ONLY_OPPORTUNITY_STATUSES as readonly string[]).includes(status.trim())
}

/**
 * DB filter that keeps owner-only statuses out of shared lists (applied in SQL,
 * before LIMIT, so pages are never short). Null when the role is unrestricted.
 * NOT (status = ANY(...)) also drops rows with no status, matching the
 * `missing = draft` rule.
 */
export function buildOpportunityStatusFilters(role: string | null | undefined): DbFilter[] {
  const parsed = parseUserRolesArray(role) ?? resolveSessionUserRole(role) ?? UserRolesArray.visitor
  if (isPlatformAdmin(parsed as UserRolesArray)) return []
  return [{ field: 'status', operator: 'not-in', value: [...OWNER_ONLY_OPPORTUNITY_STATUSES] }]
}

export interface OpportunityViewRow {
  visibility?: OpportunityVisibility | string
  isConfidential?: boolean
  createdBy?: string
  anonymousPoster?: boolean
  organizationId?: string | null
  /** Lifecycle status. Draft/archived (or missing) rows are owner/admin only. */
  status?: string | null
}

/**
 * Row-level access after fetch (by-id, slug detail, guest detail, petition sign).
 * Gates lifecycle status, visibility and confidentiality. Guests pass
 * `userRole: visitor` with no userId.
 */
export function canViewOpportunity(
  opportunity: OpportunityViewRow,
  ctx: OpportunityVisibilityContext,
): boolean {
  const userRole =
    ctx.userRole === UserRolesArray.visitor ? UserRolesArray.visitor : assertKnownUserRole(ctx.userRole)
  const isOwner = Boolean(ctx.userId && opportunity.createdBy && ctx.userId === opportunity.createdBy)

  if (isOwner || isPlatformAdmin(userRole)) {
    // Owners and platform admins keep full access to their drafts/archived rows,
    // still subject to the confidentiality gate below for non-admin owners.
  } else if (isOwnerOnlyOpportunityStatus(opportunity.status)) {
    return false
  }

  if (opportunity.isConfidential && !hasConfidentialAccess(userRole)) {
    return false
  }

  const visibility = (opportunity.visibility ?? 'public') as OpportunityVisibility

  if (visibility === 'entity') {
    if (isPlatformAdmin(userRole)) return true
    if (ctx.userId && opportunity.createdBy && ctx.userId === opportunity.createdBy) return true
    if (opportunity.organizationId && ctx.entityAccessIds?.has(opportunity.organizationId)) return true
    return false
  }

  const allowed = getAllowedVisibilityValues(userRole)
  if (!allowed) {
    return true
  }

  return allowed.includes(visibility)
}
