import type { Metadata } from 'next'
import { setRequestLocale } from 'next-intl/server'
import { routing } from '@/i18n/routing'
import type { Locale } from '@/i18n/shared'
import { buildLocalizedMetadata } from '@/lib/seo-metadata'
import React from 'react'
import { NewsList } from '@/features/news/components/news-list'
import NewsPageWrapper from '@/components/wrappers/news-page-wrapper'
import { db } from '@/lib/database'
import { auth } from '@/auth'
import { buildNewsVisibilityFilters } from '@/features/news/lib/news-visibility-filter'
import { UserRolesArray } from '@/features/auth/user-role'
import { hasRoleAtLeast } from '@/features/auth/types'
import { mapNewsDocument, mapNewsCategoryDocument } from '@/lib/news/map-news-document'
import { NewsArticle, NewsCategoryInfo } from '@/features/news/types'
import { PLATFORM_CATEGORY_INFO } from '@/features/news/lib/platform-category-info'
import { LocalePageProps } from '@/utils/page-props'
import { isValidLocale, defaultLocale } from '@/i18n/shared'
import { loadTranslations } from '@/i18n/load-translations'
import { NewsletterSubscribeForm } from '@/features/newsletter/components/newsletter-subscribe-form'
import { getTelegramMiniAppConfig } from '@/features/telegram-mini-app/lib/telegram-mini-app-config'

const categoryInfo = PLATFORM_CATEGORY_INFO

type NewsParams = {}

async function getInitialNews(): Promise<NewsArticle[]> {
  try {
    const session = await auth()
    const userRole = session?.user
      ? hasRoleAtLeast(session.user.role as UserRolesArray, UserRolesArray.visitor as UserRolesArray)
      : UserRolesArray.visitor as UserRolesArray

    const result = await db().queryDocs({
      collection: 'news',
      filters: [
        { field: 'status', operator: '==', value: 'published' },
        ...buildNewsVisibilityFilters(userRole as UserRolesArray),
      ],
      orderBy: [{ field: 'publishedAt', direction: 'desc' }],
      pagination: { limit: 12 },
    })

    if (!result.success) {
      console.error('Error fetching news:', result.error)
      return []
    }

    return result.data.map((row) => mapNewsDocument(row))
  } catch (error) {
    console.error('Error fetching initial news:', error)
    return []
  }
}

async function getNewsCategories(): Promise<NewsCategoryInfo[]> {
  try {
    const result = await db().queryDocs({
      collection: 'news_categories',
      orderBy: [{ field: 'name', direction: 'asc' }],
    })

    if (!result.success) {
      console.error('Error fetching categories:', result.error)
      return []
    }

    return result.data.map((row) => mapNewsCategoryDocument(row))
  } catch (error) {
    console.error('Error fetching news categories:', error)
    return []
  }
}

function fallbackBrowseCategories() {
  return Object.entries(PLATFORM_CATEGORY_INFO).map(([slug, info]) => ({
    id: slug,
    slug,
    name: info.name,
    icon: info.icon,
  }))
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>
}): Promise<Metadata> {
  const { locale: localeParam } = await params
  const locale = routing.locales.includes(localeParam as Locale)
    ? (localeParam as Locale)
    : routing.defaultLocale
  setRequestLocale(locale)
  return buildLocalizedMetadata({
    locale,
    path: 'news.list',
    variables: { 
      count: '12'
    },
    pathname: '/news',
  })
}

export default async function NewsPage(props: LocalePageProps<NewsParams>) {
  const params = await props.params
  const searchParams = await props.searchParams
  const locale = isValidLocale(params.locale) ? params.locale : defaultLocale
  setRequestLocale(locale)
  const translations = await loadTranslations(locale)

  const [initialArticles, categories] = await Promise.all([
    getInitialNews(),
    getNewsCategories(),
  ])

  const browseCategories =
    categories.length > 0
      ? categories.map((category) => ({
          id: category.id,
          slug: category.slug || category.id,
          name: category.name,
          icon: category.icon,
        }))
      : fallbackBrowseCategories()

  return (
    <NewsPageWrapper 
      locale={locale}
      categoryInfo={categoryInfo}
      translations={translations}
      browse
      categories={browseCategories}
      browseTitle={translations.news?.title || 'News & Updates'}
      limit={12}
      newsletter={
        <NewsletterSubscribeForm
          locale={locale}
          returnTo={'/' + locale + '/news'}
          status={typeof searchParams?.newsletter === 'string' ? searchParams.newsletter : null}
          telegramBotUsername={getTelegramMiniAppConfig().botUsername}
        />
      }
    >
      <NewsList
        initialArticles={initialArticles}
        categories={categories}
        showFilters={false}
        showSearch={false}
        limit={12}
        locale={locale}
      />
    </NewsPageWrapper>
  )
}
