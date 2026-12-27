'use client'

/**
 * News category selector — DaVinci droplist pattern.
 *
 * Trigger: the article-header category pill (same gradient SSOT as the badge).
 * On tap it opens an FsModal with a scrollable list of category blocks —
 * name, description, optional category image and a bottom statistics line
 * (flags come from ring-config `features.news.categoryStats`). Tapping a
 * block navigates to that category's articles list and closes the modal.
 */

import React, { useState } from 'react'
import Image from 'next/image'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useTranslations } from 'next-intl'
import { Eye, Newspaper } from 'lucide-react'
import { FsModal } from '@/components/ui/fs-modal'
import { pickImageSrc } from '@/lib/file/media-asset'
import { cn } from '@/lib/utils'
import {
  getNewsCategoryDisplay,
  formatNewsCategoryName,
} from '@/features/news/lib/category-display'
import type { NewsCategorySelectorItem } from '@/features/news/services/get-news-categories-with-stats'

export interface NewsCategoryStatsDisplay {
  showArticleCount: boolean
  showViews: boolean
}

interface NewsCategorySelectorProps {
  categories: NewsCategorySelectorItem[]
  /** Category of the current article (button shows this one). */
  currentCategory: string
  locale: string
  statsDisplay: NewsCategoryStatsDisplay
  className?: string
}

export function NewsCategorySelector({
  categories,
  currentCategory,
  locale,
  statsDisplay,
  className,
}: NewsCategorySelectorProps) {
  const router = useRouter()
  const t = useTranslations('modules.news')
  const [open, setOpen] = useState(false)

  const display = getNewsCategoryDisplay(currentCategory)

  const handleSelect = (slug: string) => {
    setOpen(false)
    router.push(`/${locale}/news/category/${slug}`)
  }

  return (
    <>
      {/* Category pill button — same visual SSOT as the article header badge */}
      <button
        type="button"
        onClick={() => setOpen(true)}
        className={cn(
          'group relative inline-flex items-center gap-2 rounded-full px-4 py-2',
          'bg-gradient-to-r text-white transition-transform',
          'hover:scale-[1.03] active:scale-95',
          'shadow-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
          display.gradient,
          display.glow,
          className,
        )}
        aria-haspopup="dialog"
        aria-expanded={open}
      >
        <span aria-hidden className="text-base leading-none">{display.icon}</span>
        <span className="text-sm font-semibold tracking-wide">
          {formatNewsCategoryName(currentCategory)}
        </span>
      </button>

      <FsModal
        open={open}
        onOpenChange={setOpen}
        title={t('categoriesSelectorTitle', { defaultValue: 'News categories' })}
        description={t('categoriesSelectorDescription', {
          defaultValue: 'Choose a category to browse its articles',
        })}
        desktopSize="2xl"
        hideHeaderSeparator
      >
        <div className="mx-auto flex max-w-3xl flex-col gap-3 pb-4">
          {categories.map((category) => {
            const categoryDisplay = getNewsCategoryDisplay(category.slug)
            const imageSrc = category.image ? pickImageSrc(category.image, 'thumb') : null
            const isCurrent = category.slug === currentCategory

            return (
              <button
                key={category.id}
                type="button"
                onClick={() => handleSelect(category.slug)}
                className={cn(
                  'group w-full rounded-xl border p-4 text-left transition-all',
                  'hover:-translate-y-0.5 hover:shadow-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                  isCurrent
                    ? 'border-[color-mix(in_oklch,var(--davinci-beam)_45%,transparent)] bg-[color-mix(in_oklch,var(--davinci-beam)_10%,transparent)]'
                    : 'border-border/60 bg-card hover:border-[color-mix(in_oklch,var(--davinci-beam)_35%,transparent)]',
                )}
              >
                <div className="flex items-start gap-3">
                  {imageSrc ? (
                    <div className="relative h-14 w-20 shrink-0 overflow-hidden rounded-lg bg-muted">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={imageSrc}
                        alt={category.name}
                        className="h-full w-full object-cover"
                        loading="lazy"
                      />
                    </div>
                  ) : (
                    <span
                      className={cn(
                        'flex h-11 w-11 shrink-0 items-center justify-center rounded-lg',
                        'bg-gradient-to-br text-lg text-white shadow-md',
                        categoryDisplay.gradient,
                      )}
                      aria-hidden
                    >
                      {category.icon}
                    </span>
                  )}

                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <h3 className="truncate text-sm font-semibold text-foreground">
                        {category.name}
                      </h3>
                      {isCurrent ? (
                        <span className="rounded-full bg-[color-mix(in_oklch,var(--davinci-beam)_15%,transparent)] px-2 py-0.5 text-[10px] font-medium text-[var(--davinci-beam)]">
                          {t('currentCategory', { defaultValue: 'Current' })}
                        </span>
                      ) : null}
                    </div>
                    {category.description ? (
                      <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-muted-foreground">
                        {category.description}
                      </p>
                    ) : null}

                    {/* Statistics line — ring-config gated */}
                    {(statsDisplay.showArticleCount || statsDisplay.showViews) && (
                      <div className="mt-2 flex items-center gap-3 text-[11px] text-muted-foreground">
                        {statsDisplay.showArticleCount ? (
                          <span className="inline-flex items-center gap-1">
                            <Newspaper className="h-3 w-3" />
                            {category.articleCount}{' '}
                            {t('articles', { defaultValue: 'articles' })}
                          </span>
                        ) : null}
                        {statsDisplay.showViews ? (
                          <span className="inline-flex items-center gap-1 tabular-nums">
                            <Eye className="h-3 w-3" />
                            {category.views.toLocaleString()}{' '}
                            {t('sidebar.views', { defaultValue: 'views' })}
                          </span>
                        ) : null}
                      </div>
                    )}
                  </div>
                </div>
              </button>
            )
          })}

          <Link
            href={`/${locale}/news`}
            className="mt-1 text-center text-xs text-muted-foreground hover:text-foreground"
            onClick={() => setOpen(false)}
          >
            {t('sidebar.allNews', { defaultValue: 'All news' })}
          </Link>
        </div>
      </FsModal>
    </>
  )
}

export default NewsCategorySelector
