import Link from 'next/link'
import { getTranslations } from 'next-intl/server'
import { ROUTES } from '@/constants/routes'
import type { Locale } from '@/i18n/shared'
import { Button } from '@/components/ui/button'

/**
 * Shown on /vendor/start when the user has no membership entitlement.
 * Opening a vendor store is a membership feature (same gate as the member AI CRM).
 */
export async function VendorStoreMembershipGate({ locale }: { locale: Locale }) {
  const t = await getTranslations({ locale, namespace: 'vendor.startPage.membershipGate' })
  return (
    <div
      className="mx-auto w-full max-w-xl rounded-xl border border-primary/30 bg-primary/5 p-6 text-center"
      data-testid="vendor-membership-gate"
    >
      <h1 className="mb-3 text-xl font-semibold">{t('title')}</h1>
      <p className="mb-5 text-sm text-muted-foreground">{t('body')}</p>
      <Button asChild>
        <Link href={ROUTES.MEMBERSHIP(locale)}>{t('cta')}</Link>
      </Button>
    </div>
  )
}
