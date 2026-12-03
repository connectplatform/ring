'use client'

import WalletFsModal from '@/features/wallet/components/wallet-fs-modal'
import DeskWidget from '@/features/wallet/components/desk-widget'
import CreditAddFsModal from '@/features/wallet/components/credit-add-fs-modal'
import { useTranslations } from 'next-intl'
import { useState } from 'react'
import { useSession } from 'next-auth/react'
import { Button } from '@/components/ui/button'
import { getClientCreditUnitLabel, getClientNativeTokenSymbol } from '@/lib/ring-config-client'
import type { WalletInfo } from '@/features/wallet/services/list-wallets'

export interface WalletRechargeFsModalProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  wallet: WalletInfo
  creditBalancePoints?: string
  onSuccess?: () => void
}

/**
 * Recharge flow for a native wallet: Token Desk (credit → native token) + optional card top-up.
 * Desk 'Buy {creditUnit}' tile is confidential-only (Emperor 2026-09-14) — the card
 * 'Add credits' button below remains for everyone (both opened the same CreditAddFsModal).
 */
export default function WalletRechargeFsModal({
  open,
  onOpenChange,
  wallet,
  creditBalancePoints = '0',
  onSuccess,
}: WalletRechargeFsModalProps) {
  const t = useTranslations('modules.wallet')
  const { data: session } = useSession()
  const token = wallet.tokenSymbol ?? getClientNativeTokenSymbol()
  const creditUnit = getClientCreditUnitLabel()
  const [addCreditOpen, setAddCreditOpen] = useState(false)
  const isConfidential = session?.user?.role === 'confidential'

  return (
    <>
      <WalletFsModal
        open={open}
        onOpenChange={onOpenChange}
        title={t('rechargeModalTitle', { token })}
      >
        <div className="space-y-4">
          <p className="text-sm text-muted-foreground">
            {t('rechargeModalHint', {
              token,
              creditUnit,
              address: `${wallet.address.slice(0, 6)}…${wallet.address.slice(-4)}`,
            })}
          </p>
          <DeskWidget
            variant="embedded"
            creditBalancePoints={creditBalancePoints}
            autoQuote
            onSuccess={() => {
              onSuccess?.()
              onOpenChange(false)
            }}
            // 'Buy {creditUnit}' tile inside DeskWidget renders only when this is passed —
            // confidential role gates it; non-confidential users see only 'Add credits' below.
            onPurchaseCredit={isConfidential ? () => setAddCreditOpen(true) : undefined}
          />
          <Button
            type="button"
            variant="outline"
            className="w-full"
            onClick={() => setAddCreditOpen(true)}
          >
            {t('creditBalanceItem.addCredit')}
          </Button>
        </div>
      </WalletFsModal>

      <CreditAddFsModal
        open={addCreditOpen}
        onOpenChange={setAddCreditOpen}
        source="wallet_recharge_fs_modal"
        onSuccess={() => {
          setAddCreditOpen(false)
          onSuccess?.()
        }}
      />
    </>
  )
}
