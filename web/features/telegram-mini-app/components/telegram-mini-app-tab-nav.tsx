'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useLocale, useTranslations } from 'next-intl'
import {
  Briefcase,
  CalendarDays,
  Heart,
  Home,
  Package,
  Search,
  ShoppingBag,
  ShoppingCart,
  Sparkles,
  Store,
  User,
  Users,
  type LucideIcon,
} from 'lucide-react'
import { withLocale } from '@/constants/routes'
import type { Locale } from '@/i18n/shared'
import type { TelegramMiniAppTabConfig, TelegramMiniAppTabIcon } from '@/lib/ring-config-types'
import { useOptionalStore } from '@/features/store/context'
import { isTgMiniAppTabPath } from '../lib/telegram-mini-app-paths'

const ICONS: Record<TelegramMiniAppTabIcon, LucideIcon> = {
  home: Home,
  store: Store,
  'shopping-bag': ShoppingBag,
  'shopping-cart': ShoppingCart,
  users: Users,
  package: Package,
  user: User,
  search: Search,
  heart: Heart,
  calendar: CalendarDays,
  sparkles: Sparkles,
  briefcase: Briefcase,
}

export const TG_MINI_APP_TAB_NAV_HEIGHT = 'calc(4.25rem + env(safe-area-inset-bottom, 0px))'

export type TelegramMiniAppTabNavProps = {
  tabs: TelegramMiniAppTabConfig[]
  /** Extra badge counts by tab id (overrides built-in sources). */
  badges?: Record<string, number>
}

/**
 * Config-driven bottom tab nav for the Mini App. Feature-local chrome: never forks
 * L1 bottom-navigation (which hides on /tg-mini-app). Semantic theme classes only;
 * inside Telegram the chrome sync maps themeParams onto the DaVinci variables.
 */
export default function TelegramMiniAppTabNav({ tabs, badges }: TelegramMiniAppTabNavProps) {
  const t = useTranslations('telegram-mini-app')
  const locale = useLocale() as Locale
  const pathname = usePathname() || ''
  const store = useOptionalStore()
  const cartCount = store?.totalItems ?? 0

  if (tabs.length === 0) return null

  return (
    <nav
      aria-label={t('nav.label')}
      className="fixed bottom-0 left-0 right-0 z-[9400] border-t border-border bg-background/95 text-foreground backdrop-blur-md"
      style={{
        paddingBottom:
          'max(0.4rem, env(safe-area-inset-bottom, 0px), var(--tg-safe-area-inset-bottom, 0px))',
      }}
    >
      <ul className="flex items-end justify-around px-1 pt-1">
        {tabs.map((tab) => {
          const Icon = ICONS[tab.icon ?? 'home'] ?? Home
          const active = isTgMiniAppTabPath(pathname, tab.href)
          const labelKey = `tabs.${tab.labelKey ?? tab.id}`
          const label = t.has(labelKey) ? t(labelKey) : tab.id
          const count = badges?.[tab.id] ?? (tab.badge === 'cart' ? cartCount : 0)
          return (
            <li key={tab.id} className="flex flex-1 justify-center">
              <Link
                href={withLocale(locale, tab.href)}
                className={`relative flex min-w-[3.5rem] flex-col items-center gap-0.5 px-1 py-1 text-[10px] font-medium ${
                  active ? 'text-primary' : 'text-muted-foreground'
                }`}
                aria-current={active ? 'page' : undefined}
              >
                <Icon className="h-5 w-5" strokeWidth={active ? 2.2 : 1.8} aria-hidden />
                <span>{label}</span>
                {count > 0 ? (
                  <span
                    className="absolute -top-0.5 right-2 min-w-[1.1rem] rounded-full bg-primary px-1 text-center text-[10px] leading-[1.1rem] text-primary-foreground"
                    aria-label={t('nav.badge', { count })}
                  >
                    {count > 99 ? '99+' : count}
                  </span>
                ) : null}
              </Link>
            </li>
          )
        })}
      </ul>
    </nav>
  )
}
