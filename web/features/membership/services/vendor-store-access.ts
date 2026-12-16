import 'server-only'

import { hasFeature } from '@/features/nft-gates/gate-resolver'
import type { NftGateFeature, NftGateSlug } from '@/features/nft-gates/types'
import { getMembershipEntitlement } from '@/features/membership/services/membership-entitlement'

/** Staked GateEscrow features that open a vendor store. Unstaked ownership does not. */
export const VENDOR_STORE_OPEN_FEATURES = [
  'vendor.deed',
  'vendor.license.annual',
  'vendor.license.quarterly',
] as const satisfies readonly NftGateFeature[]

export const VENDOR_STORE_OPEN_SLUGS = [
  'vendor-store-deed',
  'vendor-annual-store-license',
  'vendor-quarterly-store-license',
] as const satisfies readonly NftGateSlug[]

export type VendorStoreOpenVia = 'membership' | 'vendor_gate'

/**
 * A store can be opened with an active membership (including grace period)
 * or a staked vendor deed / store licence. `hasFeature` already requires an
 * active GateEscrow stake, so an owned but unstaked NFT does not qualify.
 */
export async function canOpenVendorStore(
  userId: string,
  role: string | undefined,
): Promise<{ entitled: boolean; via: VendorStoreOpenVia | null }> {
  const membership = await getMembershipEntitlement(userId, role)
  if (membership.entitled) return { entitled: true, via: 'membership' }
  for (const feature of VENDOR_STORE_OPEN_FEATURES) {
    if (await hasFeature(userId, feature)) return { entitled: true, via: 'vendor_gate' }
  }
  return { entitled: false, via: null }
}
