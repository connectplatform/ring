'use client'

import { Filter } from 'lucide-react'
import { useTranslations } from 'next-intl'
import FloatingSortButton from '@/components/common/floating-sort-button'
import { useNewsBrowse } from '@/features/news/components/news-browse-context'

export function NewsBrowseChrome() {
  const t = useTranslations('modules.news')
  const { browseTitle, filters, setFilters, setFiltersOpen } = useNewsBrowse()

  return (
    <div className="sticky top-0 z-20 -mx-3 mb-3 flex items-center gap-2 bg-gradient-to-b from-background via-background/80 to-transparent px-3 py-2 backdrop-blur-md sm:-mx-4 sm:px-4">
      <button
        type="button"
        onClick={() => setFiltersOpen(true)}
        className="inline-flex h-11 shrink-0 items-center gap-2 rounded-full bg-primary px-4 text-sm font-medium text-primary-foreground shadow-lg hover:bg-primary/90 lg:hidden"
      >
        <Filter className="h-4 w-4 stroke-current" aria-hidden />
        {t('filters.filterAction')}
      </button>
      <h1 className="min-w-0 truncate text-base font-medium text-foreground">{browseTitle}</h1>
      <div className="min-w-2 flex-1" />
      <FloatingSortButton
        currentSort={filters.sortBy || 'publishedAt'}
        onSortChange={(sortBy) =>
          setFilters((prev) => ({
            ...prev,
            sortBy: sortBy as typeof prev.sortBy,
          }))
        }
        menuPlacement="down"
        className="h-11 w-11"
        iconClassName="h-5 w-5"
        title={t('filters.sortBy')}
        options={[
          { value: 'publishedAt', label: t('filters.latest') },
          { value: 'views', label: t('filters.mostViewed') },
          { value: 'likes', label: t('filters.mostLiked') },
          { value: 'createdAt', label: t('filters.recentlyAdded') },
        ]}
      />
    </div>
  )
}
