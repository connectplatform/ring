import 'server-only'

import { cache } from 'react'
import { SubscriptionConductor } from '@/lib/payments/subscription/subscription-conductor'
import {
  evaluateMembershipEntitlement,
  isRoleEntitled,
  type MembershipEntitlement,
} from '@/features/membership/lib/membership-entitlement'

export {
  ENTITLED_SUBSCRIPTION_STATUSES,
  evaluateMembershipEntitlement,
  isEntitledSubscriptionStatus,
  isRoleEntitled,
  type MembershipEntitlement,
  type MembershipEntitlementReason,
} from '@/features/membership/lib/membership-entitlement'

async function loadEntitlement(
  userId: string,
  role: string | null | undefined,
): Promise<MembershipEntitlement> {
  if (!userId) {
    return { entitled: false, reason: 'not_signed_in', subscriptionStatus: null }
  }
  // Role first: member+ (including admin-granted members) needs no DB read.
  if (isRoleEntitled(role)) {
    return evaluateMembershipEntitlement({ userId, role, subscriptionStatus: null })
  }
  // A failed ledger read fails closed (not entitled) instead of throwing into pages.
  const subscription = await SubscriptionConductor.getSubscription(userId).catch(() => null)
  return evaluateMembershipEntitlement({
    userId,
    role,
    subscriptionStatus: subscription?.status ?? null,
  })
}

/**
 * Membership entitlement for one user, deduplicated per request.
 * Shared gate for membership features: vendor store onboarding and the member AI CRM.
 */
export const getMembershipEntitlement = cache(loadEntitlement)

export async function hasActiveMembership(
  userId: string,
  role: string | null | undefined,
): Promise<boolean> {
  return (await getMembershipEntitlement(userId, role)).entitled
}

async function loadEntitlementByUserId(userId: string): Promise<MembershipEntitlement> {
  if (!userId) {
    return { entitled: false, reason: 'not_signed_in', subscriptionStatus: null }
  }
  const { db } = await import('@/lib/database')
  const user = await db().findDocById<Record<string, unknown>>('users', userId)
  const role = user.success && user.data ? (user.data.role as string | undefined) : undefined
  return loadEntitlement(userId, role ?? null)
}

/**
 * Entitlement when only the user id is known (cron processor, scoped MCP keys).
 * Reads the role from `users`, then applies the same rule.
 */
export const getMembershipEntitlementByUserId = cache(loadEntitlementByUserId)
