'use client'

/**
 * News article chrome — Vikka-class right rail absorbed into Layer1.
 * Sidebar order: author, contents, similar articles, share, subscribe, stats.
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
import { motion, AnimatePresence, useInView } from 'framer-motion'
import FloatingSidebarToggle from '@/components/common/floating-sidebar-toggle'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Separator } from '@/components/ui/separator'
import { Input } from '@/components/ui/input'
import { Avatar } from '@/components/ui/avatar'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { formatDistanceToNow } from 'date-fns'
import { enUS, ru, uk, de, es } from 'date-fns/locale'
import { TwitterIcon } from '@/components/ui/icons/twitter-icon'
import { FacebookIcon } from '@/components/ui/icons/facebook-icon'
import { LinkedinIcon } from '@/components/ui/icons/linkedin-icon'
import {
  Newspaper,
  Share2,
  Mail,
  Copy,
  Calendar,
  User,
  Eye,
  ThumbsUp,
  Send,
  ChevronRight,
  Check,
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
    publishedAt?: string | Date | { toDate?: () => Date }
  }
}

const sidebarContainerVariants = {
  hidden: { opacity: 0 },
  visible: {
    opacity: 1,
    transition: { staggerChildren: 0.08, delayChildren: 0.1 },
  },
}

const cardVariants = {
  hidden: { opacity: 0, y: 20, scale: 0.98 },
  visible: {
    opacity: 1,
    y: 0,
    scale: 1,
    transition: { type: 'spring' as const, stiffness: 400, damping: 30 },
  },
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
  const [shareModalOpen, setShareModalOpen] = useState(false)
  const [isLoginDialogOpen, setIsLoginDialogOpen] = useState(false)
  const [emailSubscribed, setEmailSubscribed] = useState(false)
  const [newsletterEmail, setNewsletterEmail] = useState('')
  const [copied, setCopied] = useState(false)

  const articleFavoriteId = articleData?.id ?? articleSlug
  const { isFavorited, toggleFavorite } = useContentFavorite(articleFavoriteId)

  const authorName = articleData?.authorName || t('sidebar.author')
  const publishedAt = toDate(articleData?.publishedAt)

  const handleOpenShareModal = useCallback(() => {
    setShareModalOpen(true)
  }, [])

  const handleShare = useCallback(
    async (platform: string) => {
      const url = typeof window !== 'undefined' ? window.location.href : ''
      const title = articleData?.title || ''
      const shareUrls: Record<string, string> = {
        facebook: `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(url)}`,
        telegram: `https://t.me/share/url?url=${encodeURIComponent(url)}&text=${encodeURIComponent(title)}`,
        twitter: `https://twitter.com/intent/tweet?url=${encodeURIComponent(url)}&text=${encodeURIComponent(title)}`,
        linkedin: `https://www.linkedin.com/sharing/share-offsite/?url=${encodeURIComponent(url)}`,
      }

      if (platform === 'copy') {
        try {
          await navigator.clipboard.writeText(url)
          setCopied(true)
          setTimeout(() => setCopied(false), 2000)
        } catch (error) {
          console.error('Failed to copy:', error)
        }
      } else if (platform === 'native' && typeof navigator !== 'undefined' && navigator.share) {
        try {
          await navigator.share({ title, url })
        } catch {
          setShareModalOpen(true)
        }
      } else if (shareUrls[platform]) {
        window.open(shareUrls[platform], '_blank', 'width=600,height=400')
      }
    },
    [articleData?.title],
  )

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
      onShare: handleOpenShareModal,
      onSave: handleSaveArticle,
      onLoginRequired: handleLoginRequired,
    }),
    [isFavorited, handleOpenShareModal, handleSaveArticle, handleLoginRequired],
  )

  const handleNewsletterSubscribe = useCallback(() => {
    if (!newsletterEmail) return
    setEmailSubscribed(true)
    setNewsletterEmail('')
    setTimeout(() => setEmailSubscribed(false), 3000)
  }, [newsletterEmail])

  const RightSidebarContent = () => {
    const sidebarRef = React.useRef<HTMLDivElement>(null)
    const isInView = useInView(sidebarRef, { once: true, margin: '-50px' })

    return (
      <motion.div
        ref={sidebarRef}
        className="space-y-5"
        initial="hidden"
        animate={isInView ? 'visible' : 'hidden'}
        variants={sidebarContainerVariants}
      >
        <motion.div variants={cardVariants}>
          <Card className="overflow-hidden">
            <CardHeader className="pb-3">
              <CardTitle className="text-base flex items-center gap-2">
                <User className="h-4 w-4 text-primary" />
                {t('sidebar.author')}
              </CardTitle>
            </CardHeader>
            <CardContent>
              <div className="flex items-center gap-3">
                <Avatar
                  src={articleData?.authorAvatar || undefined}
                  alt={authorName}
                  fallback={authorName.charAt(0)}
                  size="md"
                  className="border-2 border-primary/40"
                />
                <div className="flex-1 min-w-0">
                  <p className="font-semibold text-sm">{authorName}</p>
                  <p className="text-xs text-muted-foreground line-clamp-2">{t('authorBio')}</p>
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
            </CardContent>
          </Card>
        </motion.div>

        {tocContent ? (
          <motion.div variants={cardVariants}>
            <TableOfContents content={tocContent} />
          </motion.div>
        ) : null}

        {relatedArticles.length > 0 && (
          <motion.div variants={cardVariants}>
            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="text-base flex items-center gap-2">
                  <Newspaper className="h-4 w-4 text-primary" />
                  {t('sidebar.similar')}
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-3">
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
                      className="group flex gap-3 p-2 -mx-2 rounded-lg hover:bg-muted transition-colors"
                    >
                      <div className="flex-shrink-0 w-16 h-16 rounded-lg overflow-hidden bg-muted">
                        {thumb ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={thumb}
                            alt={article.title}
                            width={64}
                            height={64}
                            className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-105"
                          />
                        ) : null}
                      </div>
                      <div className="flex-1 min-w-0">
                        <h4 className="text-sm font-medium line-clamp-2 group-hover:text-primary transition-colors">
                          {article.title}
                        </h4>
                        {published && !Number.isNaN(published.getTime()) && (
                          <span className="text-xs text-muted-foreground mt-1 block">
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
                  className="flex items-center justify-center gap-1 text-sm font-medium text-primary hover:underline mt-2 group"
                >
                  {t('sidebar.allNews')}
                  <ChevronRight className="w-4 h-4 transition-transform group-hover:translate-x-1" />
                </Link>
              </CardContent>
            </Card>
          </motion.div>
        )}

        <motion.div variants={cardVariants}>
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-base flex items-center gap-2">
                <Share2 className="h-4 w-4 text-primary" />
                {t('sidebar.share')}
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-2">
              <div className="flex gap-2">
                {[
                  { platform: 'facebook', icon: FacebookIcon },
                  { platform: 'telegram', icon: Send },
                  { platform: 'twitter', icon: TwitterIcon },
                  { platform: 'linkedin', icon: LinkedinIcon },
                  { platform: 'copy', icon: copied ? Check : Copy },
                ].map(({ platform, icon: Icon }) => (
                  <Button
                    key={platform}
                    variant="outline"
                    size="sm"
                    className="flex-1"
                    onClick={() => void handleShare(platform)}
                  >
                    <Icon className="h-4 w-4" />
                  </Button>
                ))}
              </div>
              <AnimatePresence>
                {copied && (
                  <motion.p
                    className="text-xs text-green-600 text-center"
                    initial={{ opacity: 0, y: -5 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -5 }}
                  >
                    {t('sidebar.linkCopied')}
                  </motion.p>
                )}
              </AnimatePresence>
            </CardContent>
          </Card>
        </motion.div>

        <motion.div variants={cardVariants}>
          <Card className="border-primary/20 bg-gradient-to-br from-primary/5 to-primary/10 overflow-hidden">
            <CardHeader className="pb-3">
              <CardTitle className="text-base flex items-center gap-2">
                <Mail className="h-4 w-4 text-primary" />
                {t('sidebar.newsletter')}
              </CardTitle>
              <CardDescription>{t('sidebar.newsletterDescription')}</CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              <AnimatePresence mode="wait">
                {!emailSubscribed ? (
                  <motion.div
                    key="form"
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0, y: -10 }}
                    className="space-y-3"
                  >
                    <Input
                      type="email"
                      placeholder={t('sidebar.emailPlaceholder')}
                      value={newsletterEmail}
                      onChange={(e) => setNewsletterEmail(e.target.value)}
                    />
                    <Button
                      className="w-full"
                      onClick={handleNewsletterSubscribe}
                      disabled={!newsletterEmail}
                    >
                      {t('sidebar.subscribe')}
                    </Button>
                  </motion.div>
                ) : (
                  <motion.div
                    key="success"
                    className="text-center py-4"
                    initial={{ opacity: 0, scale: 0.9 }}
                    animate={{ opacity: 1, scale: 1 }}
                    exit={{ opacity: 0 }}
                  >
                    <div className="w-12 h-12 bg-green-100 rounded-full flex items-center justify-center mx-auto mb-3">
                      <Check className="w-6 h-6 text-green-600" />
                    </div>
                    <div className="text-green-600 font-medium mb-2">{t('sidebar.subscribed')}</div>
                    <p className="text-sm text-muted-foreground">{t('sidebar.checkEmail')}</p>
                  </motion.div>
                )}
              </AnimatePresence>
              <p className="text-xs text-muted-foreground text-center">{t('sidebar.noSpam')}</p>
            </CardContent>
          </Card>
        </motion.div>

        {articleData && (articleData.views || articleData.likes || articleData.tags?.length) && (
          <motion.div variants={cardVariants}>
            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="text-base flex items-center gap-2">
                  <Eye className="h-4 w-4 text-primary" />
                  {t('sidebar.statistics')}
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-3">
                {articleData.views !== undefined && (
                  <div className="flex justify-between text-sm">
                    <span className="text-muted-foreground flex items-center gap-1">
                      <Eye className="w-3.5 h-3.5" />
                      {t('sidebar.views')}
                    </span>
                    <span className="font-medium">{articleData.views.toLocaleString()}</span>
                  </div>
                )}
                {articleData.likes !== undefined && (
                  <div className="flex justify-between text-sm">
                    <span className="text-muted-foreground flex items-center gap-1">
                      <ThumbsUp className="w-3.5 h-3.5" />
                      {t('sidebar.likes')}
                    </span>
                    <span className="font-medium">{articleData.likes}</span>
                  </div>
                )}
                {articleData.tags && articleData.tags.length > 0 && (
                  <>
                    <Separator />
                    <div>
                      <p className="text-sm font-medium mb-2">{t('tags')}</p>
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
              </CardContent>
            </Card>
          </motion.div>
        )}
      </motion.div>
    )
  }

  return (
    <ArticleHeaderCallbacksProvider value={headerCallbacks}>
      <div className="min-h-full text-foreground relative transition-colors duration-300">
        <div className="flex min-h-full flex-col lg:flex-row">
          <div className="min-w-0 flex-1 pb-24 lg:pb-8">{children}</div>
          <div className="ring-right-rail hidden w-[320px] shrink-0 self-stretch min-h-0 lg:block">
            <div className="sticky top-8 px-1">
              <RightSidebarContent />
            </div>
          </div>
        </div>

        <FloatingSidebarToggle
          isOpen={rightSidebarOpen}
          onToggle={setRightSidebarOpen}
          mobileWidth="90%"
          tabletWidth="380px"
        >
          <RightSidebarContent />
        </FloatingSidebarToggle>

        <Dialog open={shareModalOpen} onOpenChange={setShareModalOpen}>
          <DialogContent className="sm:max-w-md">
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2">
                <Share2 className="w-5 h-5 text-primary" />
                {t('sidebar.share')}
              </DialogTitle>
            </DialogHeader>
            <div className="space-y-4 py-4">
              <div className="grid grid-cols-4 gap-3">
                {[
                  { platform: 'facebook', icon: FacebookIcon, label: 'Facebook', bg: 'bg-blue-600 hover:bg-blue-700' },
                  { platform: 'telegram', icon: Send, label: 'Telegram', bg: 'bg-sky-500 hover:bg-sky-600' },
                  { platform: 'twitter', icon: TwitterIcon, label: 'Twitter', bg: 'bg-black hover:bg-gray-800' },
                  { platform: 'copy', icon: copied ? Check : Copy, label: copied ? t('sidebar.linkCopied') : t('sidebar.share'), bg: copied ? 'bg-green-600' : 'bg-gray-600 hover:bg-gray-700' },
                ].map(({ platform, icon: Icon, label, bg }) => (
                  <button
                    key={platform}
                    type="button"
                    onClick={() => void handleShare(platform)}
                    className={`flex flex-col items-center gap-2 p-4 rounded-lg text-white ${bg} transition-colors`}
                  >
                    <Icon className="w-6 h-6" />
                    <span className="text-xs font-medium">{label}</span>
                  </button>
                ))}
              </div>
              <div className="flex gap-2 mt-4">
                <Input
                  value={typeof window !== 'undefined' ? window.location.href : ''}
                  readOnly
                  className="flex-1 text-sm"
                />
                <Button
                  variant="outline"
                  onClick={() => void handleShare('copy')}
                  className={copied ? 'text-green-600 border-green-600' : ''}
                >
                  {copied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                </Button>
              </div>
            </div>
          </DialogContent>
        </Dialog>

        <UnifiedLoginComponent
          open={isLoginDialogOpen}
          onClose={() => setIsLoginDialogOpen(false)}
        />
      </div>
    </ArticleHeaderCallbacksProvider>
  )
}
