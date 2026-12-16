import 'server-only'

import { db } from '@/lib/database'
import type { DatabaseFilter } from '@/lib/database/interfaces/IDatabaseService'
import { requireEntityAdmin } from '@/features/admin/entities/services/admin-entity-access'

export interface AdminEntityUserOption {
  id: string
  name: string | null
  email: string | null
  photoURL: string | null
}

type UserRow = Record<string, unknown> & { id: string }

/** Deleted accounts never show up in the picker; both storage spellings are checked. */
const NOT_DELETED: DatabaseFilter[] = [
  { field: 'account_status', operator: 'not-in', value: ['deleted', 'deletion_pending'], missingMatches: true },
  { field: 'accountStatus', operator: 'not-in', value: ['deleted', 'DELETED', 'deletion_pending', 'DELETION_PENDING'], missingMatches: true },
]

/**
 * User picker for the admin entity console (owner, representatives).
 * Searches name, username and email.
 */
export async function searchAdminEntityUsers(term: string, limit = 20): Promise<AdminEntityUserOption[]> {
  await requireEntityAdmin()

  const q = term.trim()
  if (q.length < 2) return []
  const capped = Math.min(Math.max(limit, 1), 20)
  const pattern = `%${q}%`

  const fields: DatabaseFilter[] = [
    { field: 'name', operator: 'ilike', value: pattern },
    { field: 'username', operator: 'ilike', value: pattern },
    { field: 'email', operator: 'ilike', value: pattern },
  ]
  const results = await Promise.all(
    fields.map((field) => db().findDocs<UserRow>('users', [field, ...NOT_DELETED], { limit: capped })),
  )

  const byId = new Map<string, UserRow>()
  for (const result of results) {
    for (const row of result.success && result.data ? result.data : []) {
      if (!byId.has(String(row.id))) byId.set(String(row.id), row)
    }
  }

  return [...byId.values()].slice(0, capped).map((row) => ({
    id: String(row.id),
    name: (row.name as string | null) ?? null,
    email: (row.email as string | null) ?? null,
    photoURL: (row.photoURL as string | null) ?? null,
  }))
}
