import { contactIdFor } from '@/features/email-crm/lib/owner-ids'

/**
 * Stable contact document id from email address.
 * Member-owned contacts are namespaced by owner so two owners never share a row.
 */
export function contactIdForEmail(email: string, ownerUserId?: string | null): string {
  return contactIdFor(email, ownerUserId)
}
