'use client'

/**
 * News article chrome — wallet-class shell (Layer1 DaVinci).
 *
 * RingRightRailLayout + flush DavinciCenterPane (same primitives as /wallet).
 * Right rail (desktop, sticky): author, contents, similar articles,
 * newsletter, stats — DaVinci glass panels. On mobile/tablet the same rail
 * content is reachable via the floating sidebar toggle.
 *
 * Share moved to the bottom action bar (page-level SocialShare, gated by the
 * user's linked communication channels). Save/bookmark stays in the header
 * via ArticleHeaderCallbacksProvider.
 */

import React, { useCallback, useMemo, useState } from 'react'
import Link from 'next/link'
import { useLocale, useTranslations } from 'next-intl'
import { useSession } from 'next-auth/react'
import { ArticleHeaderCallbacksProvider } from '@/features/news/components/article-header-callbacks'
import { TableOfContents } from '@/features/news/components/table-of-contents'
import UnifiedLoginComponent from '@/features/auth/components/unified-login-component'
import { useContentFavorite } from '@/features/news/hooks/use-content-favorite'
import { toast } from '@/hooks/use-toast'
import RingRightRailLayout from '@/components/layout/ring-right-rail-layout'
import { DavinciCenterPane } from '@/components/layout/davinci-center-pane'
import { DavinciGlassPanel } from '@/lib/ui/davinci'
import { Avatar } from '@/components/ui/avatar'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Separator } from '@/components/ui/separator'
import { formatDistanceToNow } from 'date-fns'
import { enUS, ru, uk, de, es } from 'date-fns/locale'
import {
  Calendar,
  Check,
  Copy,
  Eye,
  Mail,
  Newspaper,
  Send,
  ThumbsUp,
  User,
  ChevronRight,
} from 'lucide-react'
import { pickImageSrc } from '@/lib/file/media-asset'
import type { MediaImageAsset } from '@/lib/file/media-asset'

function toDate(value: unknown): Date | null {
  if (!value) return null
  if (value instanceof Date) return value
  if (typeof value === 'string' || typeof value === 'number') {
    const date = new Date(value)
    return Number.isNaN(date.getTime()) ? null : date
  }
  if (typeof value === 'object' && value && 'toDate' in value && typeof (value as { toDate?: () => Date }).toDate === 'function') {
    return (value as { toDate: () => Date }).toDate()
  }
  return null
}

function getDateLocale(locale: string) {
  switch (locale) {
    case 'ru':
      return ru
    case 'uk':
      return uk
    case 'de':
      return de
    case 'es':
      return es
    default:
      return enUS
  }
}

export type NewsArticleRelatedItem = {
  id: string
  title: string
  slug: string
  category?: string
  featuredImage?: string
  featuredImageAsset?: MediaImageAsset
  publishedAt?: string | Date | { toDate?: () => Date }
  views?: number
}

interface NewsArticleWrapperProps {
  children: React.ReactNode
  locale: string
  articleSlug?: string
  tocContent?: string
  relatedArticles?: NewsArticleRelatedItem[]
  articleData?: {
    id?: string
    title?: string
    excerpt?: string
    category?: string
    tags?: string[]
    views?: number
    likes?: number
    authorName?: string
    authorAvatar?: string
    /** Ring username handle — rendered under the author name when present. */
    authorUsername?: string
    publishedAt?: string | Date | { toDate?: () => Date }
  }
}

export default function NewsArticleWrapper({
  children,
  locale,
  articleSlug,
  tocContent = '',
  relatedArticles = [],
  articleData,
}: NewsArticleWrapperProps) {
  const { data: session } = useSession()
  const t = useTranslations('modules.news')
  const currentLocale = useLocale()
  const [rightSidebarOpen, setRightSidebarOpen] = useState(false)
  const [isLoginDialogOpen, setIsLoginDialogOpen] = useState(false)
  const [emailSubscribed, setEmailSubscribed] = useState(false)
  const [newsletterEmail, setNewsletterEmail] = useState('')

  const articleFavoriteId = articleData?.id ?? articleSlug
  const { isFavorited, toggleFavorite } = useContentFavorite(articleFavoriteId)

  const authorName = articleData?.authorName || t('sidebar.author')
  const authorUsername = articleData?.authorUsername?.trim() || ''
  const publishedAt = toDate(articleData?.publishedAt)

  const handleSaveArticle = useCallback(async () => {
    if (!session?.user) return
    try {
      const favorited = await toggleFavorite()
      toast({
        title: favorited
          ? t('savedToFavorites', { defaultValue: 'Saved' })
          : t('removedFromFavorites', { defaultValue: 'Removed from saved' }),
      })
    } catch {
      toast({
        variant: 'destructive',
        title: t('saveFailed', { defaultValue: 'Could not save article' }),
      })
    }
  }, [session?.user, toggleFavorite, t])

  const handleLoginRequired = useCallback(() => {
    setIsLoginDialogOpen(true)
  }, [])

  const headerCallbacks = useMemo(
    () => ({
      isBookmarked: isFavorited,
      onSave: handleSaveArticle,
      onLoginRequired: handleLoginRequired,
    }),
    [isFavorited, handleSaveArticle, handleLoginRequired],
  )

  const handleNewsletterSubscribe = useCallback(() => {
    if (!newsletterEmail) return
    setEmailSubscribed(true)
    setNewsletterEmail('')
    setTimeout(() => setEmailSubscribed(false), 3000)
  }, [newsletterEmail])

  const RightRailContent = (
    <div className="space-y-4">
      {/* Author — avatar, full name, ring-username */}
      <DavinciGlassPanel
        title={t('sidebar.author')}
        icon={<User className="h-3.5 w-3.5" />}
      >
        <div className="flex items-center gap-3">
          <Avatar
            src={articleData?.authorAvatar || undefined}
            alt={authorName}
            fallback={authorName.charAt(0)}
            size="md"
            className="border-2 border-[color-mix(in_oklch,var(--davinci-beam)_40%,transparent)]"
          />
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-semibold">{authorName}</p>
            {authorUsername ? (
              <p className="truncate text-xs text-[var(--davinci-beam)]">
                @{authorUsername}
              </p>
            ) : (
              <p className="line-clamp-2 text-xs text-muted-foreground">{t('authorBio')}</p>
            )}
          </div>
        </div>
        {publishedAt && !Number.isNaN(publishedAt.getTime()) && (
          <div className="mt-3 flex items-center gap-2 text-xs text-muted-foreground">
            <Calendar className="h-3.5 w-3.5" />
            <span>
              {formatDistanceToNow(publishedAt, {
                addSuffix: true,
                locale: getDateLocale(currentLocale),
              })}
            </span>
          </div>
        )}
      </DavinciGlassPanel>

      {tocContent ? <TableOfContents content={tocContent} /> : null}

      {relatedArticles.length > 0 && (
        <DavinciGlassPanel
          title={t('sidebar.similar')}
          icon={<Newspaper className="h-3.5 w-3.5" />}
        >
          <div className="space-y-2">
            {relatedArticles.slice(0, 5).map((article) => {
              const thumb = pickImageSrc(
                article.featuredImageAsset || article.featuredImage,
                'thumb',
              )
              const published = toDate(article.publishedAt)
              return (
                <Link
                  key={article.id}
                  href={`/${locale}/news/${article.slug}`}
                  className="group -mx-2 flex gap-3 rounded-lg p-2 transition-colors hover:bg-muted"
                >
                  <div className="h-14 w-14 shrink-0 overflow-hidden rounded-lg bg-muted">
                    {thumb ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={thumb}
                        alt={article.title}
                        width={56}
                        height={56}
                        className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                      />
                    ) : null}
                  </div>
                  <div className="min-w-0 flex-1">
                    <h4 className="line-clamp-2 text-sm font-medium transition-colors group-hover:text-[var(--davinci-beam)]">
                      {article.title}
                    </h4>
                    {published && !Number.isNaN(published.getTime()) && (
                      <span className="mt-1 block text-xs text-muted-foreground">
                        {formatDistanceToNow(published, {
                          addSuffix: true,
                          locale: getDateLocale(currentLocale),
                        })}
                      </span>
                    )}
                  </div>
                </Link>
              )
            })}
            <Link
              href={`/${locale}/news`}
              className="group mt-1 flex items-center justify-center gap-1 text-sm font-medium text-[var(--davinci-beam)] hover:underline"
            >
              {t('sidebar.allNews')}
              <ChevronRight className="h-4 w-4 transition-transform group-hover:translate-x-1" />
            </Link>
          </div>
        </DavinciGlassPanel>
      )}

      <DavinciGlassPanel
        title={t('sidebar.newsletter')}
        icon={<Mail className="h-3.5 w-3.5" />}
        description={t('sidebar.newsletterDescription')}
      >
        {emailSubscribed ? (
          <div className="flex items-center gap-2 py-2 text-sm text-green-600">
            <Check className="h-4 w-4" />
            {t('sidebar.subscribed')}
          </div>
        ) : (
          <div className="space-y-2">
            <Input
              type="email"
              placeholder={t('sidebar.emailPlaceholder')}
              value={newsletterEmail}
              onChange={(e) => setNewsletterEmail(e.target.value)}
            />
            <Button
              variant="outline"
              className="w-full"
              onClick={handleNewsletterSubscribe}
              disabled={!newsletterEmail}
            >
              {t('sidebar.subscribe')}
            </Button>
            <p className="text-center text-xs text-muted-foreground">{t('sidebar.noSpam')}</p>
          </div>
        )}
      </DavinciGlassPanel>

      {articleData && (articleData.views || articleData.likes || articleData.tags?.length) ? (
        <DavinciGlassPanel
          title={t('sidebar.statistics')}
          icon={<Eye className="h-3.5 w-3.5" />}
        >
          <div className="space-y-3">
            {articleData.views !== undefined && (
              <div className="flex justify-between text-sm">
                <span className="flex items-center gap-1 text-muted-foreground">
                  <Eye className="h-3.5 w-3.5" />
                  {t('sidebar.views')}
                </span>
                <span className="font-medium tabular-nums">{articleData.views.toLocaleString()}</span>
              </div>
            )}
            {articleData.likes !== undefined && (
              <div className="flex justify-between text-sm">
                <span className="flex items-center gap-1 text-muted-foreground">
                  <ThumbsUp className="h-3.5 w-3.5" />
                  {t('sidebar.likes')}
                </span>
                <span className="font-medium tabular-nums">{articleData.likes}</span>
              </div>
            )}
            {articleData.tags && articleData.tags.length > 0 && (
              <>
                <Separator />
                <div>
                  <p className="mb-2 text-sm font-medium">{t('tags')}</p>
                  <div className="flex flex-wrap gap-1">
                    {articleData.tags.slice(0, 5).map((tag) => (
                      <Link key={tag} href={`/${locale}/news?tag=${encodeURIComponent(tag)}`}>
                        <Badge variant="outline" className="text-xs hover:bg-primary/10">
                          #{tag}
                        </Badge>
                      </Link>
                    ))}
                  </div>
                </div>
              </>
            )}
          </div>
        </DavinciGlassPanel>
      ) : null}
    </div>
  )

  return (
    <ArticleHeaderCallbacksProvider value={headerCallbacks}>
      <RingRightRailLayout
        showRightRail
        flushCenterPane
        railWidth={320}
        isOpen={rightSidebarOpen}
        onToggle={setRightSidebarOpen}
        rightRail={RightRailContent}
      >
        <DavinciCenterPane contentClassName="pb-24 lg:pb-10">{children}</DavinciCenterPane>
      </RingRightRailLayout>

      <UnifiedLoginComponent
        open={isLoginDialogOpen}
        onClose={() => setIsLoginDialogOpen(false)}
      />
    </ArticleHeaderCallbacksProvider>
  )
}
