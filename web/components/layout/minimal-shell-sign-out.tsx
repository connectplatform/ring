'use client'

import { useLocale, useTranslations } from 'next-intl'
import { useAuth } from '@/hooks/use-auth'
import { ROUTES } from '@/constants/routes'
import type { Locale } from '@/i18n/shared'

/** Sign-out for the suspended-account shell. Navigation is not mounted there. */
export function MinimalShellSignOut() {
  const locale = useLocale() as Locale
  const t = useTranslations('common')
  const { signOut } = useAuth()

  return (
    <button
      type="button"
      className="text-sm text-muted-foreground hover:text-foreground"
      onClick={() => {
        void signOut({ redirectTo: ROUTES.LOGIN(locale) })
      }}
    >
      {t('actions.signOut')}
    </button>
  )
}
