import React from 'react'
import { NotificationProvider } from '@/features/notifications/components/notification-provider'
import { FCMPermissionPrompt } from '@/components/providers/fcm-provider'
import { I18nProvider } from '@/components/providers/i18n-provider'
import { TelegramMiniAppLocaleSync } from '@/components/providers/telegram-mini-app-locale-sync'
import { TelegramMiniAppChromeSync } from '@/components/providers/telegram-mini-app-chrome-sync'
import Navigation from '@/components/navigation/navigation'
import { HreflangLinks } from '@/components/seo/hreflang-links'
import { AppContentShell } from '@/components/layout/ring-app-shell'
import { ReferralAttributionEffect } from '@/components/refcodes/referral-attribution-effect'
import { CurtainHost } from '@/features/curtain/components/curtain-host'
import { CreditRewardReceivedListener } from '@/features/wallet/components/credit-reward-received-listener'
import { GlobalTunnelListeners } from '@/components/providers/global-tunnel-listeners'
import { DocumentHtmlLang } from '@/components/layout/document-html-lang'
import { getBrandName } from '@/lib/site-branding'
import { getEnabledLocales } from '@/lib/ring-config-core'
import { isCreditRewardsEnabled } from '@/lib/ring-config-core'
import { EnabledLocalesProvider } from '@/components/providers/enabled-locales-provider'
import { getUserOnboardingPendingSegments } from '@/features/onboarding/server'
import { UserOnboardingGate } from '@/features/onboarding/components/user-onboarding-gate'
import { LoginBackButton } from '@/features/auth/components/login-back-button'
import { MinimalShellSignOut } from '@/components/layout/minimal-shell-sign-out'
import type { Locale } from '@/i18n/shared'
import type { JsonRecord } from '@/lib/i18n/merge-messages'
import type { MessageScope } from '@/lib/i18n/message-scope-resolver'

export interface LocaleAppChromeProps {
  locale: Locale
  messages: JsonRecord
  messageScope: MessageScope
  hreflangPath?: string
  showReferralAttribution?: boolean
  /** Minimal shell for suspended-account flows (no main navigation). Login is leaner still. */
  variant?: 'full' | 'minimal' | 'login'
  children: React.ReactNode
}

/**
 * Single locale shell — I18n, notifications, navigation, content frame.
 * Mounted once per [locale] segment; auth guards live in nested layouts only.
 */
export async function LocaleAppChrome({
  locale,
  messages,
  messageScope,
  hreflangPath,
  showReferralAttribution = true,
  variant = 'full',
  children,
}: LocaleAppChromeProps) {
  // Pending user-segment onboarding for clones that set
  // user.requiredProfileFields (empty = no gate). Guests / satisfied users get [].
  const pendingOnboardingSegments =
    variant === 'full' ? await getUserOnboardingPendingSegments() : []

  if (variant === 'login') {
    return (
      <I18nProvider locale={locale} messages={messages} initialScope={messageScope}>
        <DocumentHtmlLang />
        {hreflangPath != null ? <HreflangLinks pathname={hreflangPath} /> : null}
        <div className="flex min-h-screen flex-col bg-background">
          <div className="px-4 pt-4 sm:px-6">
            <LoginBackButton />
          </div>
          <div className="flex flex-1 flex-col">{children}</div>
        </div>
      </I18nProvider>
    )
  }

  return (
    <I18nProvider locale={locale} messages={messages} initialScope={messageScope}>
      <DocumentHtmlLang />
      {hreflangPath != null ? <HreflangLinks pathname={hreflangPath} /> : null}
      <NotificationProvider>
        <TelegramMiniAppLocaleSync />
        <TelegramMiniAppChromeSync />
        {/* Must sit under NextIntlClientProvider — banners use useTranslations + next-intl router. */}
        <GlobalTunnelListeners />
        {/* Localized push/permission prompt — needs BOTH contexts: FCM (ancestor
            AppClientShell) and I18nProvider (this tree). Suppresses itself on login. */}
        <FCMPermissionPrompt />
        {isCreditRewardsEnabled() ? <CreditRewardReceivedListener /> : null}
        <UserOnboardingGate
          pendingSegments={pendingOnboardingSegments}
          locale={locale}
        />
        {showReferralAttribution && variant === 'full' ? <ReferralAttributionEffect /> : null}
        {variant === 'full' ? <CurtainHost /> : null}
        {variant === 'minimal' ? (
          <div className="flex min-h-screen flex-col bg-background">
            <header className="flex items-center justify-between border-b px-6 py-4">
              <span className="text-sm font-semibold tracking-tight">{getBrandName()}</span>
              <MinimalShellSignOut />
            </header>
            <main className="flex flex-1 items-center justify-center p-6">{children}</main>
          </div>
        ) : (
          <EnabledLocalesProvider locales={getEnabledLocales()}>
            <div className="flex flex-col min-h-screen">
              <Navigation />
              <main className="flex-grow md:pl-(--sidebar-total-w)">
                <AppContentShell>{children}</AppContentShell>
              </main>
            </div>
          </EnabledLocalesProvider>
        )}
      </NotificationProvider>
    </I18nProvider>
  )
}
