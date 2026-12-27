'use client'

/**
 * NEWS ARTICLE HEADER — wallet-class vertical flow (Layer1 DaVinci)
 * ================================================================
 * Strict vertical order at the top of the center pane:
 *   1. Article title
 *   2. Date ('Dec 22, 2026 (3 days ago)') + reading time ('7 min read')
 *   3. Category selector button + inline tags
 *   4. Author block (mobile/tablet only — desktop shows it in the right rail)
 *   5. Excerpt as a presentable glass block
 *   6. Optional OG/hero image
 *
 * Like / comment / revise / share live at the bottom of the article (page).
 * Bottom tags row + bottom author card are preserved by the page.
 */

import React, { useRef, useEffect, useState, useCallback } from 'react'
import Image from 'next/image'
import Link from 'next/link'
import { useSession } from 'next-auth/react'
import { useArticleHeaderCallbacks } from '@/features/news/components/article-header-callbacks'
import { motion, useScroll, useSpring } from 'framer-motion'
import { format, formatDistanceToNow } from 'date-fns'
import {
  ArrowLeft,
  Bookmark,
  Calendar,
  Clock,
  User,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Avatar } from '@/components/ui/avatar'
import { cn } from '@/lib/utils'
import { davinciGlassSurface } from '@/lib/ui/davinci'
import { pickImageSrc } from '@/lib/file/media-asset'
import type { MediaImageAsset } from '@/lib/file/media-asset'
import { NewsCategorySelector } from '@/features/news/components/news-category-selector'
import type {
  NewsCategorySelectorItem,
} from '@/features/news/services/get-news-categories-with-stats'
import type { NewsCategoryStatsDisplay } from '@/features/news/components/news-category-selector'

// =============================================================================
// TYPES
// =============================================================================

export interface NewsArticleHeaderProps {
  article: {
    title: string
    excerpt?: string
    category: string
    featuredImage?: string
    featuredImageAsset?: MediaImageAsset
    authorName: string
    authorAvatar?: string
    /** Ring username handle (mobile author block shows @username when present). */
    authorUsername?: string
    publishedAt: Date
    views?: number
    likes?: number
    tags?: string[]
    featured?: boolean
  }
  locale: string
  readingTime: {
    text: string
    minutes: number
  }
  translations: {
    byAuthor?: string
    featured?: string
    backToNews?: string
    minRead?: string
  }
  /** Selector data — categories with server-computed stats. */
  categories?: NewsCategorySelectorItem[]
  statsDisplay?: NewsCategoryStatsDisplay
  userHasLiked?: boolean
  likeCount?: number
  showReadingProgress?: boolean
  blurDataUrl?: string
  /** Controlled bookmark state when parent wires user_favorites API. */
  isBookmarked?: boolean
  onSave?: () => void
  onLoginRequired?: () => void
}

// =============================================================================
// SUB-COMPONENTS
// =============================================================================

/** Reading Progress Bar (fixed at top on scroll) */
const ReadingProgressBar: React.FC<{ show?: boolean }> = ({ show = true }) => {
  const { scrollYProgress } = useScroll()
  const scaleX = useSpring(scrollYProgress, {
    stiffness: 100,
    damping: 30,
    restDelta: 0.001,
  })

  if (!show) return null

  return (
    <motion.div
      className="fixed left-0 right-0 top-0 z-50 h-1 origin-left"
      style={{ scaleX }}
    >
      <div className="h-full bg-gradient-to-r from-[var(--davinci-beam)] via-emerald-400 to-[var(--davinci-beam)] opacity-80" />
    </motion.div>
  )
}

/** Mobile/tablet author block: avatar + full name + ring-username */
const MobileAuthorBlock: React.FC<{
  name: string
  username?: string
  avatar?: string
  date: Date
  byAuthor?: string
}> = ({ name, username, avatar, date, byAuthor = 'By' }) => {
  const initials = name
    .split(' ')
    .map((n) => n[0])
    .join('')
    .toUpperCase()
    .slice(0, 2)

  return (
    <div className="flex items-center gap-3 lg:hidden">
      <Avatar
        src={avatar || undefined}
        alt={name}
        fallback={initials}
        size="sm"
        className="border border-[color-mix(in_oklch,var(--davinci-beam)_35%,transparent)]"
      />
      <div className="min-w-0 leading-tight">
        <p className="truncate text-sm font-semibold text-foreground">{name}</p>
        {username ? (
          <p className="truncate text-xs text-[var(--davinci-beam)]">@{username}</p>
        ) : (
          <p className="truncate text-xs text-muted-foreground">
            {byAuthor} · {format(date, 'MMM d, yyyy')}
          </p>
        )}
      </div>
    </div>
  )
}

// =============================================================================
// MAIN COMPONENT
// =============================================================================

export const NewsArticleHeader: React.FC<NewsArticleHeaderProps> = ({
  article,
  locale,
  readingTime,
  translations,
  categories = [],
  statsDisplay = { showArticleCount: true, showViews: false },
  userHasLiked: _userHasLiked = false,
  likeCount: _likeCount,
  showReadingProgress = true,
  blurDataUrl,
  isBookmarked: isBookmarkedProp,
  onSave: onSaveProp,
  onLoginRequired: onLoginRequiredProp,
}) => {
  const headerRef = useRef<HTMLElement>(null)
  const [localBookmarked, setLocalBookmarked] = useState(false)
  const fromWrapper = useArticleHeaderCallbacks()
  const onSave = onSaveProp ?? fromWrapper.onSave
  const onLoginRequired = onLoginRequiredProp ?? fromWrapper.onLoginRequired
  const isBookmarked = isBookmarkedProp ?? fromWrapper.isBookmarked ?? localBookmarked
  const { data: session } = useSession()

  const heroSrc = pickImageSrc(
    article.featuredImageAsset || article.featuredImage,
    'hero',
  )
  const resolvedBlur = blurDataUrl || article.featuredImageAsset?.derivatives?.blur

  const handleSave = useCallback(() => {
    if (!session?.user) {
      onLoginRequired?.()
      return
    }
    if (isBookmarkedProp === undefined) {
      setLocalBookmarked((prev) => !prev)
    }
    onSave?.()
  }, [session?.user, onSave, onLoginRequired, isBookmarkedProp])

  // Check for reduced motion preference
  const [prefersReducedMotion, setPrefersReducedMotion] = useState(false)
  useEffect(() => {
    const mediaQuery = window.matchMedia('(prefers-reduced-motion: reduce)')
    setPrefersReducedMotion(mediaQuery.matches)

    const handler = (e: MediaQueryListEvent) => setPrefersReducedMotion(e.matches)
    mediaQuery.addEventListener('change', handler)
    return () => mediaQuery.removeEventListener('change', handler)
  }, [])

  const publishedDate = article.publishedAt
  const hasValidDate = publishedDate && !Number.isNaN(publishedDate.getTime())
  const minRead = readingTime?.minutes ?? 0

  return (
    <>
      <ReadingProgressBar show={showReadingProgress && !prefersReducedMotion} />

      <motion.header
        ref={headerRef}
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.4, ease: 'easeOut' }}
        className="relative"
      >
        {/* Top chrome row: back + save */}
        <div className="mb-5 flex items-center justify-between gap-2">
          <Link href={`/${locale}/news`}>
            <Button
              variant="ghost"
              size="sm"
              className="gap-2 text-muted-foreground hover:text-foreground"
              aria-label={translations.backToNews || 'Back to News'}
            >
              <ArrowLeft className="h-4 w-4" />
              <span className="text-sm">{translations.backToNews || 'Back to News'}</span>
            </Button>
          </Link>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            onClick={handleSave}
            className={cn(
              'h-9 w-9 text-muted-foreground hover:text-foreground',
              isBookmarked && 'text-amber-500',
            )}
            aria-label="Save article"
          >
            <Bookmark className={cn('h-4 w-4', isBookmarked && 'fill-current')} />
          </Button>
        </div>

        {/* 1. Title — top of the center pane */}
        <h1 className="mb-4 text-3xl font-bold leading-tight tracking-tight text-foreground sm:text-4xl">
          {article.title}
        </h1>

        {/* 2. Date + reading time */}
        <div className="mb-5 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted-foreground">
          {hasValidDate && (
            <span className="inline-flex items-center gap-1.5">
              <Calendar className="h-3.5 w-3.5" />
              {format(publishedDate, 'MMM d, yyyy')}
              <span className="text-muted-foreground/60">
                ({formatDistanceToNow(publishedDate, { addSuffix: true })})
              </span>
            </span>
          )}
          <span className="text-muted-foreground/40">·</span>
          <span className="inline-flex items-center gap-1.5">
            <Clock className="h-3.5 w-3.5" />
            {minRead} {translations.minRead || 'min read'}
          </span>
        </div>

        {/* 3. Category selector button + inline tags */}
        <div className="mb-6 flex flex-wrap items-center gap-3">
          {categories.length > 0 ? (
            <NewsCategorySelector
              categories={categories}
              currentCategory={article.category}
              locale={locale}
              statsDisplay={statsDisplay}
            />
          ) : null}
          {article.tags && article.tags.length > 0 && (
            <div className="flex flex-wrap items-center gap-2">
              {article.tags.slice(0, 5).map((tag) => (
                <Link
                  key={tag}
                  href={`/${locale}/news?tag=${encodeURIComponent(tag)}`}
                  className={cn(
                    'rounded-full border border-border/60 px-3 py-1 text-xs',
                    'bg-muted/60 text-muted-foreground transition-colors',
                    'hover:bg-muted hover:text-foreground',
                  )}
                >
                  #{tag}
                </Link>
              ))}
              {article.tags.length > 5 && (
                <span className="px-1 text-xs text-muted-foreground">
                  +{article.tags.length - 5}
                </span>
              )}
            </div>
          )}
        </div>

        {/* 4. Author block — mobile/tablet only (desktop: right rail) */}
        <div className="mb-6">
          <MobileAuthorBlock
            name={article.authorName}
            username={article.authorUsername}
            avatar={article.authorAvatar}
            date={publishedDate}
            byAuthor={translations.byAuthor}
          />
        </div>

        {/* 5. Excerpt — presentable glass block */}
        {article.excerpt && (
          <div className={cn(davinciGlassSurface, 'mb-8 rounded-xl px-5 py-4')}>
            <p className="text-base italic leading-relaxed text-foreground/90 md:text-lg">
              {article.excerpt}
            </p>
          </div>
        )}

        {/* 6. Optional OG/hero image */}
        {heroSrc && (
          <div className="relative mb-10 aspect-[16/9] overflow-hidden rounded-2xl border border-[color-mix(in_oklch,var(--davinci-glass-border)_60%,transparent)]">
            <Image
              src={heroSrc}
              alt={article.title}
              fill
              className="object-cover"
              priority
              placeholder={resolvedBlur ? 'blur' : 'empty'}
              blurDataURL={resolvedBlur}
              sizes="(max-width: 768px) 100vw, (max-width: 1200px) 90vw, 70vw"
            />
          </div>
        )}
      </motion.header>
    </>
  )
}

export default NewsArticleHeader
