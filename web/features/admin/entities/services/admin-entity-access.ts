import 'server-only'

import { auth } from '@/auth'
import { db } from '@/lib/database'
import { isPlatformAdmin } from '@/features/auth/user-role'

/** Thrown when a caller is not an authenticated platform admin. */
export class AdminEntityAccessError extends Error {
  readonly status = 403
  constructor(message = 'Admin access required') {
    super(message)
    this.name = 'AdminEntityAccessError'
  }
}

/** Thrown when the target entity does not exist. */
export class AdminEntityNotFoundError extends Error {
  readonly status = 404
  constructor(entityId: string) {
    super('Entity not found')
    this.name = 'AdminEntityNotFoundError'
  }
}

/** Thrown for invalid input; `details` carries a field → message map when available. */
export class AdminEntityValidationError extends Error {
  readonly status = 400
  constructor(
    message: string,
    public readonly fields?: Record<string, string>,
  ) {
    super(message)
    this.name = 'AdminEntityValidationError'
  }
}

/** Authenticate and require platform-admin role. Returns the acting user id. */
export async function requireEntityAdmin(): Promise<string> {
  const session = await auth()
  if (!session?.user?.id) {
    throw new AdminEntityAccessError('Authentication required')
  }
  if (!isPlatformAdmin(session.user.role)) {
    throw new AdminEntityAccessError()
  }
  return session.user.id
}

// --- Shared shapes ---------------------------------------------------------------------------

export type AdminEntityUserRef = {
  id: string
  name: string | null
  email: string | null
  photoURL: string | null
}

type UserRow = Record<string, unknown> & { id: string }

function toUserRef(row: UserRow | null): AdminEntityUserRef | null {
  if (!row) return null
  return {
    id: String(row.id),
    name: (row.name as string | null) ?? null,
    email: (row.email as string | null) ?? null,
    photoURL: (row.photoURL as string | null) ?? null,
  }
}

/** Load user references for a list of ids, skipping rows that no longer exist. */
export async function loadUserRefs(userIds: string[]): Promise<Map<string, AdminEntityUserRef>> {
  const unique = [...new Set(userIds.filter(Boolean))]
  if (unique.length === 0) return new Map()

  const result = await db().findDocs<UserRow>('users', [
    { field: 'id', operator: 'in', value: unique },
  ])
  const out = new Map<string, AdminEntityUserRef>()
  if (result.success && result.data) {
    for (const row of result.data) {
      const ref = toUserRef(row)
      if (ref) out.set(ref.id, ref)
    }
  }
  return out
}

/** Load one user row; `null` when missing or deleted. */
export async function loadActiveUser(userId: string): Promise<UserRow | null> {
  const result = await db().findDocById<UserRow>('users', userId)
  if (!result.success || !result.data) return null
  const status = String(
    result.data.account_status ?? result.data.accountStatus ?? '',
  ).toLowerCase()
  if (status === 'deleted' || status === 'deletion_pending') return null
  return result.data
}

/** A user that may own or represent an entity. */
export async function requireActiveUser(userId: string): Promise<UserRow> {
  const user = await loadActiveUser(userId)
  if (!user) {
    throw new AdminEntityValidationError('User not found or no longer active', { userId })
  }
  return user
}
