'use client'

import { useEffect, useRef } from 'react'
import { usePathname, useRouter } from 'next/navigation'
import { useLocale } from 'next-intl'
import { withLocale } from '@/constants/routes'
import type { Locale } from '@/i18n/shared'
import {
  getTelegramWebApp,
  isInsideTelegramMiniApp,
  telegramSupports,
} from '../lib/telegram-web-app'
import { resolveTgMiniAppParent } from '../lib/telegram-mini-app-paths'

export type UseTelegramBackButtonOptions = {
  /** Explicit locale-agnostic parent. Overrides `parents` and the segment fallback. */
  href?: string | null
  /** Prefix to parent map (longest prefix wins). */
  parents?: Record<string, string>
  /** Custom handler (for example close a sheet). Takes precedence over navigation. */
  onBack?: () => void
}

/**
 * Generic Telegram BackButton (Bot API 6.1+). Visible on every non-root Mini App screen,
 * pointing at the logical parent; hidden only on the root (BACKBUTTON_VISIBLE).
 * No-op outside Telegram. Cleanup removes the click handler but does not hide, so the
 * next screen replaces it without a flicker.
 * When the kit is on (`telegramMiniApp.enabled`), the L1 chrome sync skips its global
 * `backButtonHref` handler so only this hook drives the button.
 */
export function useTelegramBackButton(options: UseTelegramBackButtonOptions = {}): void {
  const { href, parents, onBack } = options
  const pathname = usePathname() || ''
  const router = useRouter()
  const locale = useLocale() as Locale
  const onBackRef = useRef(onBack)
  onBackRef.current = onBack
  const parentsKey = parents ? JSON.stringify(parents) : ''

  useEffect(() => {
    const tg = getTelegramWebApp()
    const back = tg?.BackButton
    if (!isInsideTelegramMiniApp(tg) || !back || !telegramSupports(tg, '6.1')) return

    const parent =
      href !== undefined ? href : resolveTgMiniAppParent(pathname, parentsKey ? JSON.parse(parentsKey) : {})
    if (!parent && !onBackRef.current) {
      try {
        back.hide()
      } catch {
        /* ignore */
      }
      return
    }

    const handler = () => {
      if (onBackRef.current) {
        onBackRef.current()
        return
      }
      if (parent) router.push(withLocale(locale, parent))
    }
    back.onClick(handler)
    back.show()
    return () => {
      try {
        back.offClick(handler)
      } catch {
        /* ignore */
      }
    }
  }, [href, parentsKey, pathname, locale, router])
}
