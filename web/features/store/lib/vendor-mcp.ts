import 'server-only'

import { getVendorEntities } from '@/features/entities/services/vendor-entity'
import {
  buildScopedMcpActor,
  McpKeyService,
} from '@/features/email-crm/services/mcp-key-service'
import { runWithMcpActor, type McpActor } from '@/lib/auth/mcp-actor-context'
import { isKnownStoreCategory } from '@/features/store/services/store-categories-service'
import type { VendorDraftPatch } from '@/features/store/lib/vendor-draft-patch'

/** Member ring-mcp scope for one vendor owner's store catalog. Not the platform key. */
export const STORE_VENDOR_SCOPE = 'store:vendor'

export async function ownedVendorEntityIds(userId: string): Promise<string[]> {
  const rows = await getVendorEntities(userId)
  return rows.map((row) => row.id).filter(Boolean)
}

export async function vendorEntityOwnedBy(userId: string, vendorEntityId: string): Promise<boolean> {
  if (!userId || !vendorEntityId) return false
  const owned = await ownedVendorEntityIds(userId)
  return owned.includes(vendorEntityId)
}

/**
 * Issue or reuse the owner's store:vendor key. The plaintext token is discarded;
 * callers run as the scoped actor the guard would build from that key.
 */
export async function ensureVendorStoreActor(ownerUserId: string): Promise<McpActor> {
  const keys = await McpKeyService.list(ownerUserId)
  const existing = keys.find(
    (key) => !key.revokedAt && (key.scopes || []).includes(STORE_VENDOR_SCOPE),
  )
  const row = existing ?? null
  if (row) return buildScopedMcpActor(row)

  const created = await McpKeyService.create({
    ownerUserId,
    createdBy: ownerUserId,
    label: 'Vendor store',
    scopes: [STORE_VENDOR_SCOPE],
  })
  const stored = await McpKeyService.get(created.key.id)
  if (!stored) throw new Error('Vendor store key was not stored')
  return buildScopedMcpActor(stored)
}

export function runAsVendorStoreKey<T>(ownerUserId: string, fn: (actor: McpActor) => Promise<T>): Promise<T> {
  return ensureVendorStoreActor(ownerUserId).then((actor) => runWithMcpActor(actor, () => fn(actor)))
}

export type { VendorDraftPatch }

export async function sanitizeVendorDraftPatch(input: Record<string, unknown>): Promise<VendorDraftPatch> {
  const patch: VendorDraftPatch = {}
  const name = String(input.name || '').trim()
  if (name.length >= 3 && name.length <= 100) patch.name = name

  const description = String(input.description || '').trim()
  if (description && description.length <= 5000) patch.description = description

  const longDescription = String(input.longDescription || '').trim()
  if (longDescription && longDescription.length <= 20000) patch.longDescription = longDescription

  const priceNum =
    typeof input.price === 'number' ? input.price : Number(String(input.price || '').replace(',', '.'))
  if (Number.isFinite(priceNum) && priceNum > 0 && priceNum < 1_000_000_000) {
    patch.price = String(priceNum)
  }

  const category = String(input.category || '').trim()
  if (category && (await isKnownStoreCategory(category))) patch.category = category

  return patch
}
