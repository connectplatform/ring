'use client'

import { Filter } from 'lucide-react'
import { useTranslations } from 'next-intl'
import { Button } from '@/components/ui/button'
import { QuickSearchFilter } from '@/components/common/quick-search-filter'
import { davinciGlassSurface } from '@/lib/ui/davinci/glass-surface'
import { cn } from '@/lib/utils'
import { useNewsBrowse } from '@/features/news/components/news-browse-context'
import type { NewsFilters } from '@/features/news/types'

const SORT_OPTIONS: Array<{ value: NonNullable<NewsFilters['sortBy']>; labelKey: 'latest' | 'mostViewed' | 'mostLiked' | 'recentlyAdded' }> = [
  { value: 'publishedAt', labelKey: 'latest' },
  { value: 'views', labelKey: 'mostViewed' },
  { value: 'likes', labelKey: 'mostLiked' },
  { value: 'createdAt', labelKey: 'recentlyAdded' },
]

export function NewsFiltersPanel({
  presentation = 'rail',
}: {
  presentation?: 'rail' | 'sheet'
}) {
  const t = useTranslations('modules.news')
  const {
    filters,
    setFilters,
    searchTerm,
    setSearchTerm,
    categories,
    lockedCategory,
    setFiltersOpen,
  } = useNewsBrowse()

  const applyCategory = (category: string | undefined) => {
    setFilters((prev) => ({ ...prev, category }))
  }

  return (
    <div
      className={cn(
        presentation === 'rail' ? cn(davinciGlassSurface, 'space-y-4 p-4') : 'space-y-4 p-4',
      )}
    >
      {presentation === 'rail' ? (
        <div className="flex items-center gap-2 text-sm font-semibold text-foreground">
          <Filter className="h-4 w-4" aria-hidden />
          {t('filters.filterAction')}
        </div>
      ) : null}

      <QuickSearchFilter
        value={searchTerm}
        onChange={setSearchTerm}
        placeholder={t('filters.searchPlaceholder')}
        aria-label={t('filters.searchPlaceholder')}
      />

      {!lockedCategory ? (
        <div className="space-y-2">
          <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            {t('allCategories')}
          </p>
          <div className="flex flex-col gap-1">
            <button
              type="button"
              onClick={() => applyCategory(undefined)}
              className={cn(
                'rounded-lg px-3 py-2 text-left text-sm transition-colors',
                !filters.category
                  ? 'bg-primary text-primary-foreground'
                  : 'hover:bg-muted',
              )}
            >
              {t('allCategories')}
            </button>
            {categories.map((category) => {
              const slug = category.slug || category.id
              return (
                <button
                  key={slug}
                  type="button"
                  onClick={() => applyCategory(slug)}
                  className={cn(
                    'rounded-lg px-3 py-2 text-left text-sm transition-colors',
                    filters.category === slug
                      ? 'bg-primary text-primary-foreground'
                      : 'hover:bg-muted',
                  )}
                >
                  {category.icon}{' '}
                  {t.has(`categories.${slug}` as 'categories.other')
                    ? t(`categories.${slug}` as 'categories.other')
                    : category.name}
                </button>
              )
            })}
          </div>
        </div>
      ) : null}

      <div className="space-y-2">
        <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
          {t('filters.sortBy')}
        </p>
        <div className="flex flex-col gap-1">
          {SORT_OPTIONS.map((option) => (
            <button
              key={option.value}
              type="button"
              onClick={() => setFilters((prev) => ({ ...prev, sortBy: option.value }))}
              className={cn(
                'rounded-lg px-3 py-2 text-left text-sm transition-colors',
                (filters.sortBy || 'publishedAt') === option.value
                  ? 'bg-primary text-primary-foreground'
                  : 'hover:bg-muted',
              )}
            >
              {t(`filters.${option.labelKey}`)}
            </button>
          ))}
        </div>
      </div>

      <Button
        type="button"
        variant={filters.featured ? 'default' : 'outline'}
        className="w-full"
        onClick={() => setFilters((prev) => ({ ...prev, featured: !prev.featured }))}
      >
        {t('filters.featuredOnly')}
      </Button>

      {presentation === 'sheet' ? (
        <Button type="button" className="w-full" onClick={() => setFiltersOpen(false)}>
          {t('filters.filterAction')}
        </Button>
      ) : null}
    </div>
  )
}
