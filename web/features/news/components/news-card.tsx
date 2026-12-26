'use client'

import React, { useEffect, useState } from 'react'
import Link from 'next/link'
import { NewsArticle } from '@/features/news/types'
import { formatDistanceToNow } from 'date-fns'
import { de, enUS, es, ru, uk } from 'date-fns/locale'
import { useTranslations } from 'next-intl'
import { Eye, Heart, MessageCircle } from 'lucide-react'
import { pickImageSrc } from '@/lib/file/media-asset'
import { toIsoDate } from '@/lib/serialization/to-iso-date'
import { davinciGlassSurface } from '@/lib/ui/davinci/glass-surface'
import { DavinciGlassChip } from '@/lib/ui/davinci'
import { cn } from '@/lib/utils'

interface NewsCardProps {
  article: NewsArticle
  showExcerpt?: boolean
  showStats?: boolean
  className?: string
  locale?: string
}

/** OG slot first, then SEO override — same SSOT as `/news/[slug]` metadata. */
export function newsOgImageSrc(article: NewsArticle): string {
  return (
    pickImageSrc(article.featuredImageAsset || article.featuredImage, 'og') ||
    article.seo?.ogImage ||
    ''
  )
}

function CoverFallback() {
  return (
    <div
      className="absolute inset-0 bg-[color-mix(in_oklch,var(--davinci-beam)_16%,var(--card))]"
      aria-hidden
    >
      <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_top_right,color-mix(in_oklch,var(--davinci-beam)_28%,transparent),transparent_58%)]" />
    </div>
  )
}

export function NewsCard({
  article,
  showExcerpt = true,
  showStats = true,
  className = '',
  locale = 'en',
}: NewsCardProps) {
  const t = useTranslations('modules.news')
  const publishedDate = new Date(toIsoDate(article.publishedAt ?? article.createdAt))
  const dateLocale = { uk, ru, de, es, en: enUS }[locale] ?? enUS
  const categoryName = t.has(`categories.${article.category}` as 'categories.other')
    ? t(`categories.${article.category}` as 'categories.other')
    : article.category.replace('-', ' ').replace(/\b\w/g, (letter) => letter.toUpperCase())

  const ogSrc = newsOgImageSrc(article)
  const ogOriginal =
    (typeof article.featuredImage === 'string' && article.featuredImage) ||
    article.featuredImageAsset?.url ||
    article.seo?.ogImage ||
    ''
  const [coverSrc, setCoverSrc] = useState(ogSrc)
  const [coverFailed, setCoverFailed] = useState(false)
  const [imageReady, setImageReady] = useState(false)

  useEffect(() => {
    setCoverSrc(ogSrc)
    setCoverFailed(false)
    setImageReady(false)
  }, [ogSrc])

  const showCover = Boolean(coverSrc) && !coverFailed
  const href = `/${locale}/news/${article.slug}`

  return (
    <Link href={href} className={cn('block min-w-0', className)}>
      <article className={cn(davinciGlassSurface, '@container overflow-hidden p-0')}>
        <div className="relative aspect-[1200/630] overflow-hidden rounded-t-[15px] bg-muted">
          {showCover ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={coverSrc}
              alt=""
              className={cn(
                'absolute inset-0 h-full w-full object-cover transition duration-300',
                imageReady ? 'opacity-100' : 'opacity-0',
              )}
              onLoad={() => setImageReady(true)}
              onError={() => {
                if (ogOriginal && coverSrc !== ogOriginal) {
                  setCoverSrc(ogOriginal)
                  setImageReady(false)
                  return
                }
                setCoverFailed(true)
              }}
            />
          ) : (
            <CoverFallback />
          )}
          <div className="absolute inset-x-3 top-3 z-10 flex items-start justify-between gap-2">
            <span className="max-w-[68%] truncate rounded-full bg-primary px-3 py-1 text-xs font-semibold text-primary-foreground shadow-sm">
              {categoryName}
            </span>
            {article.featured ? (
              <span className="ml-auto shrink-0 rounded-full bg-background/95 px-3 py-1 text-xs font-medium text-foreground shadow-sm">
                {t('featured')}
              </span>
            ) : null}
          </div>
        </div>

        <div className="space-y-3 px-5 py-4">
          <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
            <span>
              {formatDistanceToNow(publishedDate, { addSuffix: true, locale: dateLocale })}
            </span>
            {article.authorName ? (
              <span>
                {t('byAuthor')} {article.authorName}
              </span>
            ) : null}
          </div>

          <h2 className="line-clamp-2 break-words text-2xl font-semibold leading-tight tracking-tight text-foreground">
            {article.title}
          </h2>

          {showExcerpt && article.excerpt ? (
            <p className="line-clamp-3 text-sm leading-relaxed text-muted-foreground">
              {article.excerpt}
            </p>
          ) : null}

          {article.tags.length > 0 ? (
            <div className="flex flex-wrap gap-1.5">
              {article.tags.slice(0, 4).map((tag) => (
                <DavinciGlassChip key={tag}>#{tag}</DavinciGlassChip>
              ))}
              {article.tags.length > 4 ? (
                <DavinciGlassChip>
                  {t('filters.moreTags', { count: article.tags.length - 4 })}
                </DavinciGlassChip>
              ) : null}
            </div>
          ) : null}

          {showStats ? (
            <div className="flex items-center gap-4 text-sm text-muted-foreground">
              <span className="inline-flex items-center gap-1 tabular-nums">
                <Heart className="h-3.5 w-3.5" aria-hidden />
                <span className="sr-only">{t('sidebar.likes')}</span>
                {article.likes}
              </span>
              <span className="inline-flex items-center gap-1 tabular-nums">
                <Eye className="h-3.5 w-3.5" aria-hidden />
                <span className="sr-only">{t('sidebar.views')}</span>
                {article.views}
              </span>
              <span className="inline-flex items-center gap-1 tabular-nums">
                <MessageCircle className="h-3.5 w-3.5" aria-hidden />
                {article.comments}
              </span>
            </div>
          ) : null}
        </div>
      </article>
    </Link>
  )
}
