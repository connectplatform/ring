/**
 * Membership entitlement rules (pure, no I/O).
 *
 * One rule decides what a ring-membership unlocks: the vendor store and the
 * member AI CRM. A signed-in user is entitled when EITHER:
 * - the role is member or higher (member, confidential, admin, superadmin).
 *   This covers admin-granted members who have no subscription row. A lapsed
 *   paid membership is downgraded to subscriber by SubscriptionConductor, so a
 *   member role on its own is trusted; OR
 * - the latest subscription_ledger row is `active` or `grace_period` (covers
 *   the short window before the webhook upgrades the role to member).
 */

import { hasMemberPrivileges } from '@/features/auth/user-role'

export const ENTITLED_SUBSCRIPTION_STATUSES = ['active', 'grace_period'] as const

export type MembershipEntitlementReason =
  | 'ok'
  | 'member_role'
  | 'not_signed_in'
  | 'role_below_member'
  | 'no_subscription'
  | 'subscription_inactive'

export interface MembershipEntitlement {
  entitled: boolean
  reason: MembershipEntitlementReason
  subscriptionStatus: string | null
}

/** Same rule as GET /api/membership/subscription/status `hasActiveMembership`. */
export function isEntitledSubscriptionStatus(status: string | null | undefined): boolean {
  return (ENTITLED_SUBSCRIPTION_STATUSES as readonly string[]).includes(String(status ?? ''))
}

/**
 * True when the role alone entitles (no subscription read needed).
 * Case-insensitive: legacy rows may carry 'MEMBER'.
 */
export function isRoleEntitled(role: string | null | undefined): boolean {
  return hasMemberPrivileges(typeof role === 'string' ? role.trim().toLowerCase() : role)
}

export function evaluateMembershipEntitlement(input: {
  userId?: string | null
  role: string | null | undefined
  subscriptionStatus: string | null | undefined
}): MembershipEntitlement {
  const subscriptionStatus = input.subscriptionStatus ?? null
  if (input.userId !== undefined && !input.userId) {
    return { entitled: false, reason: 'not_signed_in', subscriptionStatus }
  }
  if (isRoleEntitled(input.role)) {
    return { entitled: true, reason: 'member_role', subscriptionStatus }
  }
  if (isEntitledSubscriptionStatus(subscriptionStatus)) {
    return { entitled: true, reason: 'ok', subscriptionStatus }
  }
  if (!subscriptionStatus) {
    return { entitled: false, reason: 'no_subscription', subscriptionStatus }
  }
  return { entitled: false, reason: 'subscription_inactive', subscriptionStatus }
}
