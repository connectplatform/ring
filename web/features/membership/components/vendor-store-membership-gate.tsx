import { getTranslations } from 'next-intl/server'
import type { Locale } from '@/i18n/shared'
import { MemberUpgradeGate } from '@/components/membership/member-upgrade-gate'
import { listActiveStakes } from '@/features/nft-gates/gate-escrow'
import { listOwnedGateAssets } from '@/features/nft-gates/purchase'
import type { NftGateSlug } from '@/features/nft-gates/types'
import { VENDOR_STORE_OPEN_SLUGS } from '@/features/membership/services/vendor-store-access'
import { VendorGateStakePanel } from '@/features/membership/components/vendor-gate-stake-panel'

const OPEN_SLUGS = new Set<string>(VENDOR_STORE_OPEN_SLUGS)

function isOpenSlug(slug: string): slug is NftGateSlug {
  return OPEN_SLUGS.has(slug)
}

/**
 * Inline unlock on /vendor/start. Membership payment and a staked vendor deed
 * or store licence both reveal VendorOnboardingForm on this same page.
 */
export async function VendorStoreMembershipGate({
  locale,
  userId,
}: {
  locale: Locale
  userId: string
}) {
  const t = await getTranslations({ locale, namespace: 'vendor.startPage.membershipGate' })
  const [owned, stakes] = await Promise.all([
    listOwnedGateAssets(userId),
    listActiveStakes(userId),
  ])
  const stakedAssets = new Set(stakes.map((stake) => stake.asset))
  const stakeable = owned.flatMap((record) => {
    if (!isOpenSlug(record.slug) || stakedAssets.has(record.asset)) return []
    return [{ asset: record.asset, slug: record.slug, label: record.name || record.slug }]
  })

  return (
    <div data-testid="vendor-membership-gate">
      <MemberUpgradeGate
        returnTo="/vendor/start"
        refreshOnSuccess
        title={t('title')}
        subtitle={t('body')}
        benefits={[t('benefits.store'), t('benefits.products'), t('benefits.crm')]}
        continueHref="/"
        continueLabel={t('continue')}
      />
      <VendorGateStakePanel assets={stakeable} />
    </div>
  )
}
