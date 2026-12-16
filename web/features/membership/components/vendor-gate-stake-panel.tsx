'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { useTranslations } from 'next-intl'
import { KeyRound, Loader2 } from 'lucide-react'
import { stakeGateAction } from '@/app/_actions/nft-gates'
import { Button } from '@/components/ui/button'
import type { NftGateSlug } from '@/features/nft-gates/types'

export interface VendorStakeableGate {
  asset: string
  slug: NftGateSlug
  label: string
}

/**
 * Stake a vendor deed or store licence the visitor already holds.
 * A deed or licence does not need a vendor entity. DAGI is not offered here.
 */
export function VendorGateStakePanel({ assets }: { assets: VendorStakeableGate[] }) {
  const t = useTranslations('vendor.startPage.membershipGate')
  const router = useRouter()
  const [pendingAsset, setPendingAsset] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()

  if (assets.length === 0) return null

  return (
    <section
      className="mx-auto mt-8 w-full max-w-md rounded-xl border border-primary/30 bg-primary/5 p-5 text-left"
      data-testid="vendor-gate-stake"
    >
      <div className="mb-3 flex items-center gap-2">
        <KeyRound className="h-5 w-5 text-primary" aria-hidden />
        <h2 className="text-base font-semibold">{t('stakeTitle')}</h2>
      </div>
      <p className="mb-4 text-sm text-muted-foreground">{t('stakeBody')}</p>
      <ul className="space-y-3">
        {assets.map((gate) => (
          <li key={gate.asset} className="flex items-center justify-between gap-3">
            <span className="text-sm text-foreground">{gate.label}</span>
            <Button
              type="button"
              size="sm"
              disabled={pending}
              onClick={() => {
                setError(null)
                setPendingAsset(gate.asset)
                startTransition(async () => {
                  const result = await stakeGateAction(gate.asset, gate.slug)
                  if (!result.success) {
                    setError(result.error || t('stakeError'))
                    setPendingAsset(null)
                    return
                  }
                  router.refresh()
                })
              }}
            >
              {pending && pendingAsset === gate.asset ? (
                <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden />
              ) : null}
              {t('stakeAction')}
            </Button>
          </li>
        ))}
      </ul>
      {error ? <p className="mt-3 text-sm text-destructive">{error}</p> : null}
    </section>
  )
}
