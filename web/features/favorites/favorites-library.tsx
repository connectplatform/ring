'use client'

import { useMemo, useState } from 'react'
import Link from 'next/link'
import { useTranslations } from 'next-intl'
import {
  Bookmark,
  Building2,
  Heart,
  MessageSquare,
  Newspaper,
  Search,
  ShoppingBag,
  Target,
  UserRound,
  X,
} from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import { Input } from '@/components/ui/input'
import { SelectorChip, SelectorToggle } from '@/components/ring-widgets/selector-toggle'
import { davinciGlassSurface } from '@/lib/ui/davinci'
import { cn } from '@/lib/utils'
import type { Locale } from '@/i18n/shared'
import type { FavoriteLibraryItem, FavoriteObjectType, FavoriteSource } from './load-favorites-library'
import { useMigrateLocalProductFavorites } from './use-product-favorite'

const TYPE_META: Record<FavoriteObjectType, { icon: LucideIcon; labelKey: string }> = {
  opportunity: { icon: Target, labelKey: 'favoritesTypeOpportunity' },
  entity: { icon: Building2, labelKey: 'favoritesTypeEntity' },
  product: { icon: ShoppingBag, labelKey: 'favoritesTypeStore' },
  news: { icon: Newspaper, labelKey: 'favoritesTypeNews' },
  person: { icon: UserRound, labelKey: 'favoritesTypePerson' },
  comment: { icon: MessageSquare, labelKey: 'favoritesTypeComment' },
}

type SourceFilter = 'all' | FavoriteSource
type LibraryType = 'store' | 'opportunity' | 'entity' | 'news'
type TypeSelection = { mode: 'all' } | { mode: 'types'; types: LibraryType[] }

const TYPE_CHIPS: Array<{ value: LibraryType; icon: LucideIcon; labelKey: string }> = [
  { value: 'store', icon: ShoppingBag, labelKey: 'favoritesTypeStore' },
  { value: 'opportunity', icon: Target, labelKey: 'favoritesTypeOpportunity' },
  { value: 'entity', icon: Building2, labelKey: 'favoritesTypeEntity' },
  { value: 'news', icon: Newspaper, labelKey: 'favoritesTypeNews' },
]

function matchesLibraryType(item: FavoriteLibraryItem, type: LibraryType): boolean {
  if (type === 'store') return item.objectType === 'product'
  return item.objectType === type
}

export function FavoritesLibrary({
  items,
  locale,
}: {
  items: FavoriteLibraryItem[]
  locale: Locale
}) {
  const t = useTranslations('modules.opportunities')
  const [query, setQuery] = useState('')
  const [source, setSource] = useState<SourceFilter>('all')
  const [typeSelection, setTypeSelection] = useState<TypeSelection>({ mode: 'all' })
  useMigrateLocalProductFavorites()

  const library = items

  const visible = useMemo(() => {
    const needle = query.trim().toLowerCase()
    const selected = typeSelection.mode === 'types' ? typeSelection.types : null
    return library.filter((item) => {
      if (source !== 'all' && item.source !== source) return false
      if (selected && !selected.some((type) => matchesLibraryType(item, type))) return false
      if (!needle) return true
      return item.title.toLowerCase().includes(needle)
    })
  }, [library, query, source, typeSelection])

  const filtered =
    query.trim().length > 0 || source !== 'all' || typeSelection.mode !== 'all'

  const selectAllTypes = () => setTypeSelection({ mode: 'all' })
  const toggleType = (type: LibraryType) => {
    setTypeSelection((prev) => {
      const current = prev.mode === 'types' ? prev.types : []
      const next = current.includes(type)
        ? current.filter((item) => item !== type)
        : [...current, type]
      if (next.length === 0) return { mode: 'all' }
      return { mode: 'types', types: next }
    })
  }

  return (
    <div className="w-full min-w-0 max-w-4xl">
      <div className="mb-4">
        <h1 className="flex items-center gap-2 text-2xl font-bold text-foreground">
          <Heart className="h-5 w-5" aria-hidden />
          {t('favoritesHubTitle')}
        </h1>
        <p className="text-sm text-muted-foreground">{t('favoritesLibraryLead')}</p>
      </div>

      <div className={cn(davinciGlassSurface, 'mb-4 space-y-3 p-4')}>
        <div className="relative">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
            aria-hidden
          />
          <Input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={t('favoritesSearch')}
            aria-label={t('favoritesSearch')}
            className="w-full pl-9 pr-9"
          />
          {query ? (
            <button
              type="button"
              className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
              aria-label={t('favoritesFilterAll')}
              onClick={() => setQuery('')}
            >
              <X className="h-4 w-4" />
            </button>
          ) : null}
        </div>

        <SelectorToggle
          size="sm"
          ariaLabel={t('favoritesHubTitle')}
          value={source}
          onValueChange={(next) => {
            if (next === 'all' || next === 'liked' || next === 'saved') setSource(next)
          }}
          options={[
            { value: 'all', label: t('favoritesFilterAll') },
            { value: 'liked', label: t('favoritesLiked'), icon: Heart },
            { value: 'saved', label: t('favoritesSaved'), icon: Bookmark },
          ]}
        />

        <div className="flex flex-wrap gap-2" role="group" aria-label={t('favoritesTypeAll')}>
          <SelectorChip
            selected={typeSelection.mode === 'all'}
            onClick={selectAllTypes}
            label={t('favoritesFilterAll')}
          />
          {TYPE_CHIPS.map((chip) => (
            <SelectorChip
              key={chip.value}
              selected={typeSelection.mode === 'types' && typeSelection.types.includes(chip.value)}
              onClick={() => toggleType(chip.value)}
              icon={chip.icon}
              label={t(chip.labelKey)}
            />
          ))}
        </div>
      </div>

      {visible.length === 0 ? (
        <div className={cn(davinciGlassSurface, 'px-4 py-12 text-center')}>
          <Heart className="mx-auto mb-3 h-10 w-10 text-muted-foreground/60" aria-hidden />
          <p className="text-sm text-muted-foreground">
            {filtered ? t('favoritesEmptyFiltered') : t('favoritesEmptyLibrary')}
          </p>
        </div>
      ) : (
        <ul className="space-y-2">
          {visible.map((item) => {
            const meta = TYPE_META[item.objectType]
            const Icon = meta.icon
            const body = (
              <>
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-[color-mix(in_oklch,var(--davinci-beam)_35%,transparent)] bg-[color-mix(in_oklch,var(--davinci-beam)_10%,transparent)]">
                  <Icon className="h-4 w-4 text-[var(--davinci-beam)]" aria-hidden />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium">{item.title}</span>
                  <span className="mt-0.5 flex items-center gap-2 text-xs text-muted-foreground">
                    {item.source === 'liked' ? (
                      <Heart className="h-3.5 w-3.5" aria-hidden />
                    ) : (
                      <Bookmark className="h-3.5 w-3.5" aria-hidden />
                    )}
                    {t(meta.labelKey)}
                    <span aria-hidden>·</span>
                    {item.source === 'liked' ? t('favoritesLiked') : t('favoritesSaved')}
                  </span>
                </span>
              </>
            )
            return (
              <li key={item.id}>
                {item.href ? (
                  <Link
                    href={item.href}
                    className={cn(
                      davinciGlassSurface,
                      'flex items-center gap-3 px-3 py-2.5 transition-colors hover:bg-white/5',
                    )}
                  >
                    {body}
                  </Link>
                ) : (
                  <div className={cn(davinciGlassSurface, 'flex items-center gap-3 px-3 py-2.5')}>
                    {body}
                  </div>
                )}
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}
