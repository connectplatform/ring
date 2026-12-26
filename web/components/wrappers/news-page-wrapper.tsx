'use client'

/**
 * NEWS PAGE WRAPPER - Ring Platform v2.0
 * ========================================
 * Consolidated to RingRightRailLayout + NewsPageRail.
 * Browse lists (`browse`) lift filters into the rail / FsModal like /store catalog.
 */

import React from 'react'
import { useTranslations } from 'next-intl'
import { DavinciCenterPane } from '@/components/layout/davinci-center-pane'
import RingRightRailLayout from '@/components/layout/ring-right-rail-layout'
import { NewsPageRail } from '@/components/layout/rails/news-page-rail'
import { NewsFiltersPanel } from '@/components/news/news-filters-panel'
import { FsModal } from '@/components/ui/fs-modal'
import {
  NewsBrowseProvider,
  useNewsBrowse,
} from '@/features/news/components/news-browse-context'
import type { NewsBrowseCategory } from '@/features/news/components/news-browse-context'

interface NewsPageWrapperProps {
  children: React.ReactNode
  locale: string
  categoryInfo: Record<string, { name: string; description?: string; color?: string; icon?: string; articleCount: number }>
  translations?: Record<string, any>
  browse?: boolean
  categories?: NewsBrowseCategory[]
  lockedCategory?: string
  browseTitle?: string
  newsletter?: React.ReactNode
  limit?: number
}

function NewsBrowseShell({
  children,
  locale,
  categoryInfo,
  translations,
  newsletter,
}: {
  children: React.ReactNode
  locale: string
  categoryInfo: NewsPageWrapperProps['categoryInfo']
  translations: Record<string, any>
  newsletter?: React.ReactNode
}) {
  const t = useTranslations('modules.news')
  const { filtersOpen, setFiltersOpen } = useNewsBrowse()

  return (
    <>
      <RingRightRailLayout
        rightRailPurpose="news"
        rightRailContent={[
          { blockType: 'news-filters', i18nKey: 'news.filters.filterAction' },
          { blockType: 'news-newsletter' },
          { blockType: 'news-rss' },
          { blockType: 'news-events' },
          { blockType: 'news-resources' },
        ]}
        rightRail={
          <div className="space-y-4">
            <div className="hidden lg:block">
              <NewsFiltersPanel presentation="rail" />
            </div>
            {newsletter}
            <NewsPageRail
              locale={locale}
              categoryInfo={categoryInfo}
              translations={translations}
            />
          </div>
        }
        railWidth={300}
        contentClassName="pb-24 lg:pb-8"
        flushCenterPane
      >
        <DavinciCenterPane>{children}</DavinciCenterPane>
      </RingRightRailLayout>
      <FsModal
        open={filtersOpen}
        onOpenChange={setFiltersOpen}
        title={t('filters.filterAction')}
        pinAboveMobileNav
        hideHeaderSeparator
        contentClassName="!overflow-hidden !p-0"
        className="max-lg:!h-[calc(100dvh-var(--mobile-bottom-nav-h,3.5rem))] max-lg:!max-h-[calc(100dvh-var(--mobile-bottom-nav-h,3.5rem))] max-lg:!max-w-none max-lg:!rounded-none lg:!max-w-lg"
      >
        <NewsFiltersPanel presentation="sheet" />
      </FsModal>
    </>
  )
}

export default function NewsPageWrapper({
  children,
  locale,
  categoryInfo,
  translations = {},
  browse = false,
  categories = [],
  lockedCategory,
  browseTitle,
  newsletter,
  limit = 12,
}: NewsPageWrapperProps) {
  if (browse) {
    return (
      <NewsBrowseProvider
        categories={categories}
        lockedCategory={lockedCategory}
        browseTitle={browseTitle || translations.news?.title || 'News'}
        limit={limit}
      >
        <NewsBrowseShell
          locale={locale}
          categoryInfo={categoryInfo}
          translations={translations}
          newsletter={newsletter}
        >
          {children}
        </NewsBrowseShell>
      </NewsBrowseProvider>
    )
  }

  return (
    <RingRightRailLayout
      rightRailPurpose="news"
      rightRailContent={[
        { blockType: 'news-trending', i18nKey: 'news.trending' },
        { blockType: 'news-newsletter' },
        { blockType: 'news-rss' },
        { blockType: 'news-events' },
        { blockType: 'news-resources' },
      ]}
      rightRail={
        <div className="space-y-4">
          {newsletter}
          <NewsPageRail
            locale={locale}
            categoryInfo={categoryInfo}
            translations={translations}
          />
        </div>
      }
      railWidth={300}
      contentClassName="pb-24 lg:pb-8"
      flushCenterPane
    >
      <DavinciCenterPane>
        {children}
      </DavinciCenterPane>
    </RingRightRailLayout>
  )
}
