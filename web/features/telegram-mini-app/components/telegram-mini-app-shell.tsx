'use client'

import { useEffect, useRef, useState, type ReactNode } from 'react'
import { signIn, useSession } from 'next-auth/react'
import { usePathname, useRouter } from 'next/navigation'
import { useLocale, useTranslations } from 'next-intl'
import { withLocale } from '@/constants/routes'
import type { Locale } from '@/i18n/shared'
import type { TelegramMiniAppTabConfig } from '@/lib/ring-config-types'
import { cn } from '@/lib/utils'
import TelegramMiniAppTabNav, { TG_MINI_APP_TAB_NAV_HEIGHT } from './telegram-mini-app-tab-nav'
import { getTelegramWebApp, TELEGRAM_WEB_APP_SCRIPT_SRC } from '../lib/telegram-web-app'
import { isTgMiniAppRootPath } from '../lib/telegram-mini-app-paths'
import { parseStartParam, readStartParamFromLocation } from '../lib/start-param'
import { getTelegramMiniAppConfig } from '../lib/telegram-mini-app-config'
import { shouldSkipTelegramMiniAppSignIn } from '../lib/telegram-session-guard'

/** Bounded wait for `Telegram.WebApp.initData` after the async script loads. */
const INIT_DATA_WAIT_MS = 2000
const INIT_DATA_POLL_MS = 100
const START_PARAM_HANDLED_KEY = 'ring:tg-mini-app:start-param-handled'

export type TelegramMiniAppShellProps = {
  children: ReactNode
  /** Override `ring-config.telegramMiniApp.tabs`. */
  tabs?: TelegramMiniAppTabConfig[]
  /** Extra tab badge counts by tab id. */
  badges?: Record<string, number>
  /** Optional brand header (L3 passes logo or title). */
  header?: ReactNode
  /**
   * Clone-owned bottom nav (L3 feature-local component). When set it replaces the
   * config-driven tab nav. The clone keeps its own nav, the kit keeps auth boot.
   */
  bottomNav?: ReactNode
  /** CSS height for `bottomNav` (sets `--mobile-bottom-nav-h`). Defaults to the kit nav height. */
  bottomNavHeight?: string
  /** Rendered while the session resolves (for example an instant greeting skeleton). */
  loadingFallback?: ReactNode
  /** Route `startapp` payloads on first open at the root. Default true. */
  routeStartParam?: boolean
  className?: string
}

async function waitForInitData(): Promise<string> {
  const started = Date.now()
  for (;;) {
    const initData = getTelegramWebApp()?.initData || ''
    if (initData) return initData
    if (Date.now() - started >= INIT_DATA_WAIT_MS) return ''
    await new Promise((r) => setTimeout(r, INIT_DATA_POLL_MS))
  }
}

/**
 * Brand-free Mini App shell (gold pattern lifted from the n9life clone):
 * loads telegram-web-app.js, exchanges `initData` through the existing
 * `telegram-miniapp` CredentialsProvider (server verifies the WebAppData HMAC),
 * refreshes the router, routes the `startapp` payload once, and renders the
 * config-driven tab nav (or a clone `bottomNav`). Theme and safe-area painting stay
 * in the L1 chrome sync.
 *
 * Session guard: signIn is skipped only when the current session already belongs to the
 * same Telegram user. Any other session (none, another account, a browser login without
 * telegramId) is replaced by the verified Telegram user.
 */
export default function TelegramMiniAppShell({
  children,
  tabs,
  badges,
  header,
  bottomNav,
  bottomNavHeight,
  loadingFallback,
  routeStartParam = true,
  className,
}: TelegramMiniAppShellProps) {
  const t = useTranslations('telegram-mini-app')
  const router = useRouter()
  const pathname = usePathname() || ''
  const locale = useLocale() as Locale
  const { data: session, status: sessionStatus } = useSession()
  const [bootError, setBootError] = useState<'authFailed' | null>(null)
  const [ready, setReady] = useState(false)
  const didAuth = useRef(false)
  const resolvedTabs = tabs ?? getTelegramMiniAppConfig().tabs
  const hasCustomNav = bottomNav != null
  const hasNav = hasCustomNav || resolvedTabs.length > 0
  const navHeight = hasCustomNav && bottomNavHeight ? bottomNavHeight : TG_MINI_APP_TAB_NAV_HEIGHT
  const sessionTelegramId = (session?.user as { telegramId?: string } | undefined)?.telegramId

  useEffect(() => {
    const root = document.documentElement
    root.setAttribute('data-tg-mini-app-kit', '')
    if (hasNav) root.style.setProperty('--mobile-bottom-nav-h', navHeight)
    return () => {
      root.removeAttribute('data-tg-mini-app-kit')
      root.style.removeProperty('--mobile-bottom-nav-h')
    }
  }, [hasNav, navHeight])

  useEffect(() => {
    if (sessionStatus === 'loading') return
    let cancelled = false
    async function boot() {
      if (didAuth.current) {
        if (!cancelled) setReady(true)
        return
      }
      try {
        const initData = await waitForInitData()
        if (cancelled) return
        if (initData) {
          const initUserId = getTelegramWebApp()?.initDataUnsafe?.user?.id
          if (!shouldSkipTelegramMiniAppSignIn(sessionTelegramId, initUserId)) {
            const res = await signIn('telegram-miniapp', { initData, redirect: false })
            if (cancelled) return
            if (res?.error) {
              setBootError('authFailed')
              return
            }
            router.refresh()
          }
          didAuth.current = true
        }
      } catch {
        if (!cancelled) setBootError('authFailed')
        return
      }
      if (!cancelled) setReady(true)
    }
    void boot()
    return () => {
      cancelled = true
    }
  }, [router, sessionStatus, sessionTelegramId])

  useEffect(() => {
    if (!ready || !routeStartParam || !isTgMiniAppRootPath(pathname)) return
    let raw: string | null = null
    try {
      raw = readStartParamFromLocation(
        window.location.search,
        window.location.hash,
        getTelegramWebApp()?.initDataUnsafe?.start_param,
      )
      if (!raw || window.sessionStorage.getItem(START_PARAM_HANDLED_KEY) === raw) return
      window.sessionStorage.setItem(START_PARAM_HANDLED_KEY, raw)
    } catch {
      if (!raw) return
    }
    const target = parseStartParam(raw)
    if (target.kind === 'home') return
    const href = withLocale(locale, target.href)
    if (target.kind === 'ref') {
      // Full navigation so proxy.ts stores the ref cookie (existing refcode flow).
      window.location.replace(href)
      return
    }
    router.replace(href)
  }, [ready, routeStartParam, pathname, locale, router])

  return (
    <div className={cn('min-h-screen bg-background text-foreground', className)}>
      <script src={TELEGRAM_WEB_APP_SCRIPT_SRC} async />
      {header}
      <div className={hasNav ? 'pb-[var(--mobile-bottom-nav-h,4.25rem)]' : undefined}>
        {bootError === 'authFailed' ? (
          <div className="mx-auto max-w-md px-4 py-16 text-center" role="alert">
            <p className="text-lg font-medium">{t('authFailed')}</p>
            <p className="mt-2 text-sm text-muted-foreground">{t('authFailedHint')}</p>
          </div>
        ) : ready ? (
          children
        ) : (
          loadingFallback ?? (
            <div className="mx-auto max-w-md px-4 py-16 text-center text-muted-foreground" aria-live="polite">
              {t('opening')}
            </div>
          )
        )}
      </div>
      {hasCustomNav ? bottomNav : hasNav ? <TelegramMiniAppTabNav tabs={resolvedTabs} badges={badges} /> : null}
    </div>
  )
}
