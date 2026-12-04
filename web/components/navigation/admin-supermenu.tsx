'use client'

import React, { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react'
import { Link, toAppHref, usePathname } from '@/i18n/routing'
import { useLocale, useTranslations } from 'next-intl'
import { useSession } from 'next-auth/react'
import { useWindowSearchString } from '@/hooks/use-window-search-string'
import { CircleEllipsis, X } from 'lucide-react'
import { cn } from '@/lib/utils'
import { davinciGlassSurface } from '@/lib/ui/davinci'
import { QuickSearchFilter } from '@/components/common/quick-search-filter'
import { useVendorStatus } from '@/hooks/use-vendor-status'
import { useAdminSupermenu } from '@/features/admin/use-admin-supermenu'
import { filterSupermenuGroups } from '@/features/admin/filter-admin-supermenu'
import { packSupermenuColumns } from '@/features/admin/pack-admin-supermenu-columns'
import {
  useOptionalAdminSupermenuState,
} from '@/components/navigation/admin-supermenu-context'
import type { Locale } from '@/i18n/shared'
import type { SupermenuEntry, SupermenuGroup, SupermenuLeaf } from '@/features/admin/use-admin-supermenu'

function leafIsActive(leaf: SupermenuLeaf, pathWithQuery: string): boolean {
  if (leaf.isActive) return leaf.isActive(pathWithQuery)
  const target = (leaf.href.split('?')[0] ?? leaf.href).replace(/\/$/, '') || '/'
  const current = (pathWithQuery.split('?')[0] ?? pathWithQuery).replace(/\/$/, '') || '/'
  return current === target
}

function LeafLink({
  leaf,
  pathWithQuery,
  onNavigate,
}: {
  leaf: SupermenuLeaf
  pathWithQuery: string
  onNavigate: () => void
}) {
  const active = leafIsActive(leaf, pathWithQuery)
  const Icon = leaf.icon
  return (
    <Link
      href={toAppHref(leaf.href)}
      onClick={onNavigate}
      data-current={active ? '' : undefined}
      className={cn(
        'sidebar-nav-item flex h-9 min-h-9 items-center gap-2 rounded-md px-2.5 text-sm leading-snug transition-colors',
        'hover:bg-foreground/5 data-current:bg-foreground/8',
        active && 'font-semibold text-primary',
      )}
    >
      <Icon className="size-4 shrink-0 opacity-80" strokeWidth={1.5} />
      <span className="truncate">{leaf.label}</span>
    </Link>
  )
}

function GroupColumn({
  group,
  pathWithQuery,
  onNavigate,
}: {
  group: SupermenuGroup
  pathWithQuery: string
  onNavigate: () => void
}) {
  return (
    <section className={cn(davinciGlassSurface, 'h-fit w-full min-w-0 p-3')}>
      <h3 className="mb-2 px-1 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
        {group.title}
      </h3>
      <div className="space-y-0.5">
        {group.entries.map((entry: SupermenuEntry) => {
          if (entry.kind === 'heading') {
            return (
              <div
                key={entry.id}
                className="mt-2 px-2.5 pt-1 text-[11px] font-medium tracking-wide text-muted-foreground/90 first:mt-0"
              >
                {entry.label}
              </div>
            )
          }
          return (
            <LeafLink
              key={entry.id}
              leaf={entry}
              pathWithQuery={pathWithQuery}
              onNavigate={onNavigate}
            />
          )
        })}
      </div>
    </section>
  )
}

/** Matches the desktop grid: sm 40rem / md 48rem / lg 64rem / xl 80rem. */
const SUPERMENU_COLUMN_QUERIES: ReadonlyArray<readonly [string, number]> = [
  ['(min-width: 80rem)', 5],
  ['(min-width: 64rem)', 4],
  ['(min-width: 48rem)', 3],
  ['(min-width: 40rem)', 2],
]

function supermenuColumnCount(): number {
  if (typeof window === 'undefined') return 5
  for (const [query, count] of SUPERMENU_COLUMN_QUERIES) {
    if (window.matchMedia(query).matches) return count
  }
  return 1
}

function useSupermenuColumnCount(): number {
  const [count, setCount] = useState(5)

  useEffect(() => {
    const update = () => setCount(supermenuColumnCount())
    update()
    const media = SUPERMENU_COLUMN_QUERIES.map(([query]) => window.matchMedia(query))
    for (const mq of media) mq.addEventListener('change', update)
    return () => {
      for (const mq of media) mq.removeEventListener('change', update)
    }
  }, [])

  return count
}

function useSupermenuFilter(open: boolean) {
  const [query, setQuery] = useState('')
  const deferredQuery = useDeferredValue(query)
  const isSearchStale = query !== deferredQuery

  useEffect(() => {
    if (!open) setQuery('')
  }, [open])

  return { query, setQuery, deferredQuery, isSearchStale }
}

/** Dense overlay to the right of the desktop sidebar — all permitted leaves visible. */
export function AdminSupermenuOverlay() {
  const locale = useLocale() as Locale
  const pathname = usePathname()
  const search = useWindowSearchString()
  const { data: session } = useSession()
  const tNav = useTranslations('navigation')
  const { hasVendor } = useVendorStatus()
  const state = useOptionalAdminSupermenuState()
  const { groups, dashboardItem, hasContent } = useAdminSupermenu(session?.user?.role, locale, {
    hasVendor,
  })
  const open = Boolean(state?.open && hasContent)
  const close = state?.close
  const pathWithQuery = `${pathname}${search ? `?${search}` : ''}`
  const panelDomId = 'admin-supermenu-panel'
  const { query, setQuery, deferredQuery, isSearchStale } = useSupermenuFilter(open)

  const filteredGroups = useMemo(
    () => filterSupermenuGroups(groups, deferredQuery),
    [groups, deferredQuery],
  )
  const columnCount = useSupermenuColumnCount()
  const packedColumns = useMemo(
    () => packSupermenuColumns(filteredGroups, columnCount).filter((column) => column.length > 0),
    [filteredGroups, columnCount],
  )

  useEffect(() => {
    if (!open || !close) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close({ restoreFocus: true })
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, close])

  const prevPathRef = useRef(pathWithQuery)
  useEffect(() => {
    if (!state?.open) {
      prevPathRef.current = pathWithQuery
      return
    }
    if (prevPathRef.current !== pathWithQuery) {
      prevPathRef.current = pathWithQuery
      state.close({ restoreFocus: false })
    }
  }, [pathWithQuery, state])

  if (!state || !open || !close) return null

  const dashActive = dashboardItem ? leafIsActive(dashboardItem, pathWithQuery) : false
  const DashIcon = dashboardItem?.icon
  const filterPlaceholder = tNav('sidebar.supermenuFilter')

  return (
    <div
      id={panelDomId}
      className="fixed inset-y-0 left-[var(--sidebar-total-w)] right-0 z-[60] hidden md:flex flex-col border-l border-border/40 bg-[hsl(var(--app-canvas))]/95 shadow-2xl"
      role="dialog"
      aria-modal="false"
      aria-labelledby="admin-supermenu-title"
    >
      <header className="flex shrink-0 items-center gap-2 border-b border-border/50 px-4 py-2.5">
        <h2
          id="admin-supermenu-title"
          className="shrink-0 truncate text-base font-semibold tracking-tight"
        >
          {tNav('admin.label')}
        </h2>
        {dashboardItem && DashIcon && (
          <Link
            href={toAppHref(dashboardItem.href)}
            onClick={() => close({ restoreFocus: false })}
            title={dashboardItem.label}
            aria-label={dashboardItem.label}
            data-current={dashActive ? '' : undefined}
            className={cn(
              'inline-flex size-8 items-center justify-center rounded-md transition-colors',
              'hover:bg-foreground/5 data-current:bg-foreground/8',
              dashActive && 'text-primary',
            )}
          >
            <DashIcon className="size-4.5" strokeWidth={1.5} />
          </Link>
        )}
        <QuickSearchFilter
          className="min-w-[10rem] flex-1"
          value={query}
          onChange={setQuery}
          placeholder={filterPlaceholder}
          autoFocus
          focusKey={open}
          aria-label={filterPlaceholder}
        />
        <button
          type="button"
          onClick={() => close({ restoreFocus: true })}
          className="flex size-8 shrink-0 items-center justify-center rounded-full border border-border/60 bg-background/50 hover:bg-foreground/5"
          aria-label={tNav('close')}
        >
          <X className="size-4" strokeWidth={1.5} />
        </button>
      </header>

      <div
        className={cn(
          'min-h-0 flex-1 overflow-y-auto px-3 py-3 transition-opacity',
          isSearchStale && 'opacity-70',
        )}
        aria-busy={isSearchStale}
      >
        {filteredGroups.length === 0 && deferredQuery.trim() ? (
          <p className="px-2 py-6 text-sm text-muted-foreground">
            No menu items match &ldquo;{deferredQuery.trim()}&rdquo;
          </p>
        ) : (
          <div
            className={cn(
              'grid items-start gap-3',
              'grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5',
            )}
          >
            {packedColumns.map((column) => (
              <div
                key={column.map((group) => group.id).join('|')}
                className="flex min-w-0 flex-col gap-3"
              >
                {column.map((group) => (
                  <GroupColumn
                    key={group.id}
                    group={group}
                    pathWithQuery={pathWithQuery}
                    onNavigate={() => close({ restoreFocus: false })}
                  />
                ))}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}

/** Toggle row: label left, CircleEllipsis on the right — opens Admin supermenu. */
export function AdminSupermenuToggle({
  className,
  compact,
}: {
  className?: string
  /** Rail-sized control without label (icon only). */
  compact?: boolean
}) {
  const tNav = useTranslations('navigation')
  const { data: session } = useSession()
  const locale = useLocale() as Locale
  const { hasVendor } = useVendorStatus()
  const state = useOptionalAdminSupermenuState()
  const { hasContent, isMemberPlus } = useAdminSupermenu(session?.user?.role, locale, {
    hasVendor,
  })
  const panelDomId = 'admin-supermenu-panel'

  if (!state || !isMemberPlus || !hasContent) return null

  const active = state.open

  if (compact) {
    return (
      <button
        type="button"
        ref={state.toggleRef}
        onClick={state.toggle}
        data-current={active ? '' : undefined}
        className={cn(
          'sidebar-rail-link group relative z-[1] flex w-full items-center justify-center text-white hover:bg-white/10',
          'data-current:bg-[#333333] data-current:inset-ring-1 data-current:inset-ring-white/3',
          'h-9 min-h-9 max-h-9 border-0 bg-transparent cursor-pointer',
          className,
        )}
        title={tNav('admin.label')}
        aria-label={tNav('admin.label')}
        aria-expanded={active}
        aria-controls={panelDomId}
      >
        <CircleEllipsis className="size-[18px]" strokeWidth={1.5} />
      </button>
    )
  }

  return (
    <button
      type="button"
      ref={state.toggleRef}
      onClick={state.toggle}
      data-current={active ? '' : undefined}
      aria-expanded={active}
      aria-controls={panelDomId}
      className={cn(
        'sidebar-nav-item flex h-9 w-full min-w-0 items-center justify-between gap-2 rounded-lg px-2 text-[13px] font-medium transition-colors',
        'hover:bg-foreground/5 data-current:bg-foreground/8',
        className,
      )}
    >
      <span className="truncate">{tNav('admin.label')}</span>
      <CircleEllipsis
        className={cn('size-4.5 shrink-0 text-[var(--color-contrast-medium)]', active && 'text-primary')}
        strokeWidth={1.5}
      />
    </button>
  )
}

/**
 * Mobile Admin supermenu — filter shares the title row; items fill remaining space.
 * Open state is owned by BottomNavigation (not desktop AdminSupermenuProvider).
 */
export function AdminSupermenuMobile({
  open,
  onClose,
}: {
  open: boolean
  onClose: () => void
}) {
  const locale = useLocale() as Locale
  const pathname = usePathname()
  const search = useWindowSearchString()
  const { data: session } = useSession()
  const tNav = useTranslations('navigation')
  const { hasVendor } = useVendorStatus()
  const { groups, dashboardItem, hasContent } = useAdminSupermenu(session?.user?.role, locale, {
    hasVendor,
  })
  const pathWithQuery = `${pathname}${search ? `?${search}` : ''}`
  const prevPathRef = useRef(pathWithQuery)
  const { query, setQuery, deferredQuery, isSearchStale } = useSupermenuFilter(open)

  const filteredGroups = useMemo(
    () => filterSupermenuGroups(groups, deferredQuery),
    [groups, deferredQuery],
  )

  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, onClose])

  useEffect(() => {
    if (!open) {
      prevPathRef.current = pathWithQuery
      return
    }
    if (prevPathRef.current !== pathWithQuery) {
      prevPathRef.current = pathWithQuery
      onClose()
    }
  }, [pathWithQuery, open, onClose])

  if (!open || !hasContent) return null

  const dashActive = dashboardItem ? leafIsActive(dashboardItem, pathWithQuery) : false
  const DashIcon = dashboardItem?.icon
  const filterPlaceholder = tNav('sidebar.supermenuFilter')

  return (
    <div
      id="admin-supermenu-mobile"
      className={cn(
        'fixed inset-x-0 top-0 z-[8990] flex flex-col md:hidden',
        'bottom-[var(--mobile-bottom-nav-h,calc(3.5rem+env(safe-area-inset-bottom,0px)))]',
        'border-b border-border/40 bg-[hsl(var(--app-canvas))]/95 shadow-2xl',
      )}
      role="dialog"
      aria-modal="false"
      aria-labelledby="admin-supermenu-mobile-title"
    >
      <header className="flex shrink-0 items-center gap-2 border-b border-border/50 px-3 py-2">
        <h2
          id="admin-supermenu-mobile-title"
          className="shrink-0 max-w-[28%] truncate text-sm font-semibold tracking-tight sm:max-w-none sm:text-base"
        >
          {tNav('admin.label')}
        </h2>
        {dashboardItem && DashIcon && (
          <Link
            href={toAppHref(dashboardItem.href)}
            onClick={onClose}
            title={dashboardItem.label}
            aria-label={dashboardItem.label}
            data-current={dashActive ? '' : undefined}
            className={cn(
              'inline-flex size-8 shrink-0 items-center justify-center rounded-md transition-colors',
              'hover:bg-foreground/5 data-current:bg-foreground/8',
              dashActive && 'text-primary',
            )}
          >
            <DashIcon className="size-4" strokeWidth={1.5} />
          </Link>
        )}
        <QuickSearchFilter
          className="min-w-0 flex-1"
          value={query}
          onChange={setQuery}
          placeholder={filterPlaceholder}
          autoFocus
          focusKey={open}
          inputClassName="h-9"
          aria-label={filterPlaceholder}
        />
        <button
          type="button"
          onClick={onClose}
          className="flex size-8 shrink-0 items-center justify-center rounded-full border border-border/60 bg-background/50 hover:bg-foreground/5"
          aria-label={tNav('close')}
        >
          <X className="size-4" strokeWidth={1.5} />
        </button>
      </header>

      <div
        className={cn(
          'min-h-0 flex-1 overflow-y-auto px-3 py-3 transition-opacity',
          isSearchStale && 'opacity-70',
        )}
        aria-busy={isSearchStale}
      >
        {filteredGroups.length === 0 && deferredQuery.trim() ? (
          <p className="px-2 py-6 text-sm text-muted-foreground">
            No menu items match &ldquo;{deferredQuery.trim()}&rdquo;
          </p>
        ) : (
          <div className="flex flex-col gap-3">
            {filteredGroups.map((group) => (
              <GroupColumn
                key={group.id}
                group={group}
                pathWithQuery={pathWithQuery}
                onNavigate={onClose}
              />
            ))}
          </div>
        )}
      </div>
    </div>
  )
}
