'use client'

import { useCallback, useState } from 'react'
import { Check, Share2 } from 'lucide-react'
import { useSession } from 'next-auth/react'
import { useTranslations } from 'next-intl'
import { useRouter } from '@/i18n/routing'
import { cn } from '@/lib/utils'
import { appendReferralFragment } from '@/features/refcodes/lib/referral-share-url'

type ShareEarnButtonProps = {
  className?: string
}

/**
 * Product-page Share & Earn control.
 * Copies the current URL with `#username` so referral commission can attribute the visit.
 * Without a username, opens the profile so the member can set one.
 */
export function ShareEarnButton({ className }: ShareEarnButtonProps) {
  const t = useTranslations('modules.profile')
  const router = useRouter()
  const { data: session } = useSession()
  const username =
    typeof session?.user?.username === 'string' ? session.user.username : null
  const [copied, setCopied] = useState(false)

  const onShare = useCallback(async () => {
    if (!username) {
      router.push('/profile')
      return
    }
    if (typeof window === 'undefined') return
    try {
      const tagged = appendReferralFragment(window.location.href, username)
      await navigator.clipboard.writeText(tagged)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 2000)
    } catch {
      setCopied(false)
    }
  }, [router, username])

  const label = copied
    ? t('shareEarnCopied') || 'Copied'
    : t('shareEarnWidgetTitle') || 'Share & Earn'

  return (
    <button
      type="button"
      onClick={() => void onShare()}
      className={cn(
        'flex shrink-0 items-center justify-center gap-2 rounded-xl border-2 px-4 py-3 font-medium transition-all hover:scale-[1.02]',
        'border-[color-mix(in_oklch,var(--davinci-beam)_40%,transparent)]',
        'bg-[color-mix(in_oklch,var(--davinci-beam)_10%,transparent)]',
        'text-[var(--davinci-beam)]',
        className,
      )}
      aria-live="polite"
    >
      {copied ? (
        <Check className="size-5 shrink-0" strokeWidth={1.75} />
      ) : (
        <Share2 className="size-5 shrink-0" strokeWidth={1.75} />
      )}
      <span className="whitespace-nowrap">{label}</span>
    </button>
  )
}

/** @deprecated Use ShareEarnButton. Kept so older imports still resolve to the product control. */
export const ShareEarnWidget = ShareEarnButton

export default ShareEarnButton
