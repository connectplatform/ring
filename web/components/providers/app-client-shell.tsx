'use client'

import React, { Suspense } from 'react'
import { usePathname } from 'next/navigation'
import type { Session } from 'next-auth'
import { SessionProvider } from '@/features/auth/components/session-provider'
import { CreditBalanceProvider } from '@/components/providers/credit-balance-provider'
import { Web3ScopeProvider } from '@/components/providers/web3-scope-provider'
import { WebVitalsProvider } from '@/components/providers/web-vitals-provider'
import { DeviceTelemetryProvider } from '@/components/providers/device-telemetry-provider'
import { ThemeProvider, themeDefaultFromInstance } from '@/components/providers/theme-provider'
import {
  InstanceConfigClientProvider,
  type PublicInstanceConfig,
} from '@/components/common/whitelabel/instance-config-client'
import { getPublicInstanceConfigFromSnapshot } from '@/lib/ring-config-core'
import { isLoginPath } from '@/lib/pathname-without-locale'
import { AppProvider } from '@/contexts/app-context'
import { AppShellServiceWorker } from '@/components/providers/app-shell-service-worker'
import { FCMProvider } from '@/components/providers/fcm-provider'
import { TunnelProvider } from '@/components/providers/tunnel-provider'
import { CallSessionProvider } from '@/features/calls/providers/call-session-provider'
import { StorePaymentMethodsProvider } from '@/features/store/currency-context'
import { StoreProvider } from '@/features/store/context'
import GoogleOneTap from '@/features/auth/components/google-one-tap'
import { Toaster } from '@/components/ui/toaster'
import { RingAnalyticsBeacon } from '@/components/providers/ring-analytics-beacon'
import { MediaUseTargetProvider } from '@/features/generative-media/media-use-target'
import StoreScreen from '@/app/[locale]/store/store-screen'

/**
 * Live binding so Turbopack keeps the store screen in this module's chunk
 * graph. The first click to /store then reads `default` off an evaluated module.
 */
void StoreScreen

/** Static whitelabel defaults for Suspense fallback — from ring-config snapshot. */
const APP_SHELL_STATIC_INSTANCE_CONFIG: PublicInstanceConfig =
  getPublicInstanceConfigFromSnapshot()

/** Minimal shell for cacheComponents static prerender (root Suspense fallback). Must not render route children. */
export function AppShellStaticFallback() {
  return (
    <ThemeProvider defaultTheme={themeDefaultFromInstance(APP_SHELL_STATIC_INSTANCE_CONFIG.theme?.default)}>
      <InstanceConfigClientProvider value={APP_SHELL_STATIC_INSTANCE_CONFIG}>
        <div className="min-h-screen animate-pulse bg-muted/20" aria-hidden="true" />
      </InstanceConfigClientProvider>
    </ThemeProvider>
  )
}

/** Full client chrome after hydration (session, tunnel, FCM). Wagmi loads only on web3 paths. */
export function AppClientShell({
  instanceConfig,
  session = null,
  initialExchangeRates = null,
  children,
}: {
  instanceConfig: PublicInstanceConfig
  /** SSR session from root layout — prevents loading→unauthenticated flash on protected forms. */
  session?: Session | null
  /** SSR FX rates from ring-oracle (ensureFxFeedFresh + getExchangeRates). */
  initialExchangeRates?: Record<string, number> | null
  children: React.ReactNode
}) {
  const pathname = usePathname()
  // Soft-nav to /login updates this pathname before the locale RSC swaps the
  // full chrome (nav, curtain, incoming-call banner) for the login shell.
  // Those still-mounted clients call useCallSession / useCreditBalanceContext.
  // Dropping their providers here throws and the login error boundary shows
  // "Oops". Keep one provider tree; only skip login-screen prompts.
  const loginScreen = isLoginPath(pathname)

  return (
    <SessionProvider session={session}>
      <WebVitalsProvider>
        <DeviceTelemetryProvider>
          <ThemeProvider defaultTheme={themeDefaultFromInstance(instanceConfig.theme?.default)}>
            <InstanceConfigClientProvider value={instanceConfig}>
              <AppProvider>
                <MediaUseTargetProvider>
                <FCMProvider>
                  <TunnelProvider autoConnect={false} debug={false}>
                    <CallSessionProvider>
                    <CreditBalanceProvider>
                      <Web3ScopeProvider>
                        <StorePaymentMethodsProvider initialExchangeRates={initialExchangeRates}>
                          <StoreProvider>
                            {children}
                            {loginScreen ? null : (
                              <Suspense fallback={null}>
                                <GoogleOneTap />
                              </Suspense>
                            )}
                            <Suspense fallback={null}>
                              <RingAnalyticsBeacon />
                            </Suspense>
                            <AppShellServiceWorker />
                          </StoreProvider>
                        </StorePaymentMethodsProvider>
                      </Web3ScopeProvider>
                    </CreditBalanceProvider>
                    {/* FCMPermissionPrompt moved to LocaleAppChrome — it must sit inside
                        NextIntlClientProvider for localized copy (useTranslations), and
                        login suppression is handled by the component's own isLoginPath. */}
                    <Toaster />
                    </CallSessionProvider>
                  </TunnelProvider>
                </FCMProvider>
                </MediaUseTargetProvider>
              </AppProvider>
            </InstanceConfigClientProvider>
          </ThemeProvider>
        </DeviceTelemetryProvider>
      </WebVitalsProvider>
    </SessionProvider>
  )
}
