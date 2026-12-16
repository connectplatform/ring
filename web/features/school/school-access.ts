import 'server-only'

import { getSharedPgPool } from '@/lib/database/shared-pg-pool'
import { hasMemberPrivileges, isPlatformAdmin } from '@/features/auth/user-role'
import { assertEntityRole } from '@/features/entities/lib/entity-roles'
import { SubscriptionConductor } from '@/lib/payments/subscription/subscription-conductor'
import { SubscriptionService } from '@/features/membership/services/subscription-service'
import { getSchoolConfig } from '@/lib/school/config'

type EntityRow = {
  addedBy?: string
  members?: string[]
  memberRoles?: Record<string, 'OWNER' | 'ADMIN' | 'MEMBER'>
  name?: string
}

export async function hasSchoolMemberAccess(userId: string, userRole?: string | null): Promise<boolean> {
  if (hasMemberPrivileges(userRole)) return true
  try {
    const rows = await SubscriptionConductor.getSubscriptions({
      user_id: userId,
      status: 'active',
    })
    if (rows.length > 0) return true
  } catch (error) {
    console.error('[evolvement-school] subscription ledger check skipped:', error)
  }
  try {
    return await SubscriptionService.getInstance().hasActiveMembership(userId)
  } catch (error) {
    console.error('[evolvement-school] credit membership check skipped:', error)
    return false
  }
}

export async function canAuthorSchoolCourse(
  userId: string,
  userRole?: string | null,
  entityId?: string | null,
): Promise<boolean> {
  if (isPlatformAdmin(userRole)) return true
  const cfg = getSchoolConfig()
  if (!cfg.allowEntityAdminAuthors || !entityId) return false
  try {
    const pool = await getSharedPgPool()
    const { rows } = await pool.query<{ data: EntityRow }>(
      `SELECT data FROM entities WHERE id = $1 LIMIT 1`,
      [entityId],
    )
    const entity = rows[0]?.data
    if (!entity) return false
    assertEntityRole(
      {
        addedBy: entity.addedBy,
        members: entity.members,
        memberRoles: entity.memberRoles,
        name: entity.name,
      },
      userId,
      'ADMIN',
    )
    return true
  } catch {
    return false
  }
}

type PaidHit = { orderId: string; orderReference: string }

export async function findPaidStoreOrder(
  userId: string,
  productId: string,
): Promise<PaidHit | null> {
  if (!productId) return null
  const pool = await getSharedPgPool()
  const { rows } = await pool.query<{
    id: string
    status: string | null
    pay_status: string | null
    order_reference: string | null
    items: Array<{ productId?: string }> | null
  }>(
    `SELECT id,
            data->>'status' AS status,
            data->'payment'->>'status' AS pay_status,
            COALESCE(data->>'orderReference', data->>'order_reference', id) AS order_reference,
            data->'items' AS items
       FROM orders
      WHERE COALESCE(data->>'userId', data->>'user_id') = $1
        AND (
          data->>'status' = 'paid'
          OR data->'payment'->>'status' = 'paid'
        )
      ORDER BY updated_at DESC
      LIMIT 40`,
    [userId],
  )
  for (const row of rows) {
    const items = Array.isArray(row.items) ? row.items : []
    if (items.some((item) => item?.productId === productId)) {
      return { orderId: row.id, orderReference: row.order_reference || row.id }
    }
  }
  return null
}
