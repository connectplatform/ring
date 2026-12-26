'use client'

/**
 * NEWS PAGE RAIL - Extracted right-rail content
 * ==============================================
 * Newsletter subscription, RSS feeds, upcoming events,
 * and help resources for the public news listing page.
 * Used by news-page-wrapper via RingRightRailLayout (railWidth={300}).
 */

import React from 'react'
import { useRouter } from 'next/navigation'
import {
  Rss,
  BookOpen,
  Calendar,
} from 'lucide-react'
import { useTranslations } from 'next-intl'
import { Button } from '@/components/ui/button'
import { DavinciGlassPanel } from '@/lib/ui/davinci'

export interface NewsPageRailProps {
  locale: string
  categoryInfo: Record<string, { name: string; description?: string; color?: string; icon?: string; articleCount?: number }>
  translations?: Record<string, any>
  onNavigate?: () => void
}

export function NewsPageRail({ locale, categoryInfo, translations = {}, onNavigate }: NewsPageRailProps) {
  const router = useRouter()
  const t = useTranslations('modules.news')

  const navigate = (href: string) => {
    router.push(href)
    onNavigate?.()
  }

  return (
    <div className="space-y-4">
      <DavinciGlassPanel
        title={t('sidebar.rssFeeds')}
        icon={<Rss className="h-4 w-4" />}
      >
        <div className="space-y-2">
          <a
            href="/api/news/rss"
            target="_blank"
            rel="noopener noreferrer"
            className="flex items-center gap-2 py-1 text-sm text-muted-foreground transition-colors hover:text-foreground"
          >
            <Rss className="h-4 w-4" />
            {t('sidebar.allNews')}
          </a>
          {Object.keys(categoryInfo).slice(0, 4).map((key) => (
            <a
              key={key}
              href={`/api/news/rss?category=${key}`}
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center gap-2 py-1 text-sm text-muted-foreground transition-colors hover:text-foreground"
            >
              <Rss className="h-4 w-4" />
              {t.has(`categories.${key}` as 'categories.other')
                ? t(`categories.${key}` as 'categories.other')
                : translations.news?.categories?.[key] || categoryInfo[key].name}
            </a>
          ))}
        </div>
      </DavinciGlassPanel>

      <DavinciGlassPanel
        title={t('sidebar.upcomingEvents')}
        icon={<Calendar className="h-4 w-4" />}
        description={t('sidebar.upcomingEventsDescription')}
      >
        <Button
          variant="outline"
          className="w-full"
          onClick={() => navigate(`/${locale}/news/category/events`)}
        >
          {t('sidebar.viewEvents')}
        </Button>
      </DavinciGlassPanel>

      <DavinciGlassPanel
        title={t('sidebar.helpResources')}
        icon={<BookOpen className="h-4 w-4" />}
        description={t('sidebar.helpResourcesDescription')}
      >
        <Button
          variant="link"
          className="h-auto p-0"
          onClick={() => navigate(`/${locale}/docs`)}
        >
          {t('sidebar.viewDocumentation')} →
        </Button>
      </DavinciGlassPanel>
    </div>
  )
}
