import { auth } from '@/auth'
import { hasMemberPrivileges, isPlatformAdmin } from '@/features/auth/user-role'
import { ownerScope, PLATFORM_SCOPE, type CrmScope } from '@/features/email-crm/lib/crm-scope'

/** Platform admin only (platform-wide CRM tools: analytics, ring-config channels). */
export async function requireEmailAdmin() {
  const session = await auth()
  if (!session?.user) return { error: 'Unauthorized', status: 401 as const }
  if (!isPlatformAdmin(session.user.role)) {
    return { error: 'Admin access required', status: 403 as const }
  }
  return { session }
}

type SessionOf<T> = T extends { session: infer S } ? S : never
type CrmSession = NonNullable<SessionOf<Awaited<ReturnType<typeof requireEmailAdmin>>>>

export type CrmScopeAuth =
  | { session: CrmSession; scope: CrmScope; isPlatformAdmin: boolean }
  | { error: string; status: 401 | 403; code?: 'membership_required' | 'feature_disabled' }

/**
 * Session gate for /api/admin/email/*.
 * - Platform admin: platform scope (everything).
 * - Entitled member (member role, admin-granted or paid; or an active or
 *   grace-period subscription): own rows only.
 * Same membership entitlement as the vendor store (features/membership).
 */
export async function requireCrmScope(): Promise<CrmScopeAuth> {
  const session = await auth()
  if (!session?.user?.id) return { error: 'Unauthorized', status: 401 }
  const role = session.user.role as string | undefined
  if (isPlatformAdmin(role)) {
    return { session: session as CrmSession, scope: PLATFORM_SCOPE, isPlatformAdmin: true }
  }
  if (!hasMemberPrivileges(role)) {
    return { error: 'Active membership required', status: 403, code: 'membership_required' }
  }
  const [{ memberChannelsEnabled }, { getMembershipEntitlement }] = await Promise.all([
    import('@/features/email-crm/services/crm-channel-service'),
    import('@/features/membership/services/membership-entitlement'),
  ])
  if (!memberChannelsEnabled()) {
    return { error: 'AI CRM is not enabled on this platform', status: 403, code: 'feature_disabled' }
  }
  const entitlement = await getMembershipEntitlement(session.user.id, role)
  if (!entitlement.entitled) {
    return { error: 'Active membership required', status: 403, code: 'membership_required' }
  }
  return {
    session: session as CrmSession,
    scope: ownerScope(session.user.id),
    isPlatformAdmin: false,
  }
}
