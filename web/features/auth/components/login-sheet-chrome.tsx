'use client'

import React, { useEffect, useState } from 'react'
import { useTranslations } from 'next-intl'
import { Moon, Sun } from 'lucide-react'
import { useTheme } from 'next-themes'
import AnimatedLogo from '@/components/common/widgets/animated-logo'
import { LocaleCodeMenu } from '@/components/common/locale-code-menu'
import { NavLegalFooter } from '@/components/navigation/nav-legal-footer'
import { toggleThemeWithTransition } from '@/lib/theme/ring-theme-transition'
import { cn } from '@/lib/utils'

function useKeyboardOverlap(): number {
  const [overlap, setOverlap] = useState(0)
  useEffect(() => {
    const viewport = window.visualViewport
    if (!viewport) return
    const measure = () => {
      const covered = window.innerHeight - viewport.height - viewport.offsetTop
      setOverlap(covered > 72 ? Math.round(covered) : 0)
    }
    measure()
    viewport.addEventListener('resize', measure)
    viewport.addEventListener('scroll', measure)
    return () => {
      viewport.removeEventListener('resize', measure)
      viewport.removeEventListener('scroll', measure)
    }
  }, [])
  return overlap
}

function useScreenLogoSize() {
  const [size, setSize] = useState(112)
  useEffect(() => {
    const measure = () =>
      setSize(Math.min(128, Math.round(Math.min(window.innerWidth, 520) * 0.28)))
    measure()
    window.addEventListener('resize', measure)
    return () => window.removeEventListener('resize', measure)
  }, [])
  return size
}

/** Language | publisher/version | theme. Same row as the platform menu. */
export function MobileMenuUtilityRow({
  onLocaleChange,
  roomy = false,
}: {
  onLocaleChange?: () => void
  roomy?: boolean
}) {
  const t = useTranslations('navigation')
  const { setTheme, theme, resolvedTheme } = useTheme()
  const [themeReady, setThemeReady] = useState(false)
  useEffect(() => {
    setThemeReady(true)
  }, [])
  const themeIconClass = roomy ? 'h-6 w-6' : 'h-4 w-4'
  const themeButton = (
    <button
      type="button"
      onClick={() => toggleThemeWithTransition(setTheme, theme, resolvedTheme)}
      className={cn(
        'flex items-center justify-center border border-border bg-muted/50 hover:bg-muted',
        roomy ? 'h-16 w-full rounded-2xl px-4 py-4' : 'size-11 shrink-0 rounded-xl',
      )}
      aria-label={t('toggleTheme')}
    >
      {!themeReady ? (
        <span className={themeIconClass} aria-hidden />
      ) : resolvedTheme === 'dark' ? (
        <Moon className={themeIconClass} />
      ) : (
        <Sun className={themeIconClass} />
      )}
    </button>
  )
  if (!roomy) {
    return (
      <div className="grid grid-cols-[2.75rem_minmax(0,1fr)_2.75rem] items-center gap-2">
        <LocaleCodeMenu variant="icon" align="start" onLocaleChange={onLocaleChange} />
        <NavLegalFooter density="comfortable" align="center" className="min-w-0 px-1" />
        {themeButton}
      </div>
    )
  }
  return (
    <div className="grid grid-cols-3 gap-1">
      <LocaleCodeMenu
        variant="icon"
        align="center"
        onLocaleChange={onLocaleChange}
        className="w-full"
        triggerClassName="h-16 w-full rounded-2xl px-4 py-4"
      />
      <div className="flex h-16 items-center justify-center rounded-2xl px-3 py-3">
        <NavLegalFooter density="comfortable" align="center" className="w-full text-sm" />
      </div>
      {themeButton}
    </div>
  )
}

/**
 * Shared login composition: ring-config logo, label-sized controls, and the
 * language / publisher / theme row. Used by the mobile Login sheet and /login.
 * AnimatedLogo shows the Three.js mark unless branding.logo.light is a project SVG.
 */
export function LoginSheetFrame({
  children,
  heading,
}: {
  children: React.ReactNode
  heading?: React.ReactNode
}) {
  const overlap = useKeyboardOverlap()
  const logoSize = useScreenLogoSize()
  const intrusion = overlap > 0 ? Math.max(0, overlap - 56) : 0
  return (
    <div className="flex h-full min-h-full flex-1 flex-col">
      <div
        className={cn(
          'flex min-h-0 flex-1 flex-col px-5',
          intrusion > 0 ? 'justify-end' : 'items-center justify-center py-8',
        )}
        style={intrusion > 0 ? { paddingBottom: intrusion + 16 } : undefined}
        onFocusCapture={() => {
          window.setTimeout(() => {
            const active = document.activeElement
            if (active instanceof HTMLElement && active.tagName === 'INPUT') {
              active.scrollIntoView({ block: 'end' })
            }
          }, 280)
        }}
      >
        <div className="mb-4 flex justify-center">
          <AnimatedLogo size={logoSize} />
        </div>
        {heading ? <div className="mb-6 w-full max-w-md text-center">{heading}</div> : null}
        {children}
      </div>
      {intrusion === 0 ? (
        <div className="shrink-0 border-t border-border px-2 pb-2 pt-2">
          <MobileMenuUtilityRow roomy />
        </div>
      ) : null}
    </div>
  )
}
