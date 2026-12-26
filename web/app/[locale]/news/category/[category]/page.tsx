import React from 'react'
import { Metadata } from 'next'
import { notFound } from 'next/navigation'
import Link from 'next/link'
import { db } from '@/lib/database'
import { mapNewsDocument } from '@/lib/news/map-news-document'
import { NewsArticle, NewsCategory } from '@/features/news/types'
import {
  PLATFORM_CATEGORY_INFO,
  type PlatformCategoryDisplay,
} from '@/features/news/lib/platform-category-info'
import { ROUTES } from '@/constants/routes'
import { NewsList } from '@/features/news/components/news-list'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { ArrowLeft } from 'lucide-react'
import { isValidLocale, defaultLocale, type Locale } from '@/i18n/shared'
import { SUPPORTED_LOCALES } from '@/lib/locale-config'
import { routing } from '@/i18n/routing'
import { setRequestLocale } from 'next-intl/server'
import { loadTranslations } from '@/i18n/load-translations'
import NewsPageWrapper from '@/components/wrappers/news-page-wrapper'
import { buildLocalizedMetadata } from '@/lib/seo-metadata'

interface CategoryPageParams {
  locale: string
  category: string
}

const categoryInfo = PLATFORM_CATEGORY_INFO

/**
 * Get articles for a specific category
 */
async function getCategoryArticles(category: NewsCategory, limit: number = 20): Promise<{
  articles: NewsArticle[]
  totalCount: number
  categoryInfo: PlatformCategoryDisplay
}> {
  try {
    const result = await db().queryDocs({
      collection: 'news',
      filters: [
        { field: 'category', operator: '==', value: category },
        { field: 'status', operator: '==', value: 'published' },
        { field: 'visibility', operator: 'in', value: ['public', 'subscriber'] },
      ],
      orderBy: [{ field: 'publishedAt', direction: 'desc' }],
      pagination: { limit },
    })

    if (!result.success) {
      return {
        articles: [],
        totalCount: 0,
        categoryInfo: categoryInfo[category] ?? {
          name: category,
          description: '',
          color: 'bg-gray-500',
          icon: '📝',
          articleCount: 0,
        },
      }
    }

    const articles = result.data.map((row) => mapNewsDocument(row))

    const countResult = await db().countDocs('news', [
      { field: 'category', operator: '==', value: category },
      { field: 'status', operator: '==', value: 'published' },
    ])

    const totalCount = countResult.success ? (countResult.data ?? 0) : 0
    const info = {
      ...(categoryInfo[category] ?? {
        name: category,
        description: '',
        color: 'bg-gray-500',
        icon: '📝',
        articleCount: 0,
      }),
      articleCount: totalCount,
    }

    return {
      articles,
      totalCount,
      categoryInfo: info
    }
  } catch (error) {
    console.error('Error fetching category articles:', error)
    return {
      articles: [],
      totalCount: 0,
      categoryInfo: categoryInfo[category] ?? {
        name: category,
        description: '',
        color: 'bg-gray-500',
        icon: '📝',
        articleCount: 0,
      },
    }
  }
}

export async function generateMetadata({
  params,
}: {
  params: Promise<CategoryPageParams>
}): Promise<Metadata> {
  const { locale, category } = await params
  const validLocale = routing.locales.includes(locale as Locale)
    ? (locale as Locale)
    : defaultLocale
  setRequestLocale(validLocale)

  if (!Object.keys(categoryInfo).includes(category)) {
    return {
      title: 'Category Not Found | Ring Platform',
    }
  }

  const categoryData = categoryInfo[category as NewsCategory]
  const t = await loadTranslations(validLocale)
  const localizedCategoryName =
    t.news?.categories?.[category as NewsCategory] || categoryData.name

  return buildLocalizedMetadata({
    locale: validLocale,
    path: 'news.category',
    pathname: `/news/category/${category}`,
    variables: {
      categoryName: localizedCategoryName,
      description: categoryData.description,
    },
  })
}

export default async function CategoryPage({
  params
}: {
  params: Promise<CategoryPageParams>
}) {
  const { locale, category } = await params
  const validLocale = isValidLocale(locale) ? locale : defaultLocale

  // Validate category
  if (!Object.keys(categoryInfo).includes(category)) {
    notFound()
  }

  const t = await loadTranslations(validLocale)
  const { articles, categoryInfo: catInfo } = await getCategoryArticles(category as NewsCategory)

  // Get localized category name
  const localizedCategoryName = t.news?.categories?.[category as NewsCategory] || catInfo.name

  return (
    <NewsPageWrapper
      locale={validLocale}
      categoryInfo={categoryInfo}
      translations={t}
      browse
      lockedCategory={category}
      browseTitle={localizedCategoryName}
      limit={20}
      categories={Object.entries(categoryInfo).map(([slug, info]) => ({
        id: slug,
        slug,
        name: info.name,
        icon: info.icon,
      }))}
    >
      <>
        <div className="mb-4">
          <Link href={ROUTES.NEWS(validLocale)}>
            <Button variant="ghost" className="pl-0">
              <ArrowLeft className="h-4 w-4 mr-2" />
              {t.news?.backToNews || 'Back to News'}
            </Button>
          </Link>
        </div>

        <NewsList
          initialArticles={articles}
          showFilters={false}
          showSearch={false}
          limit={20}
          locale={validLocale}
        />

        {/* Related Categories */}
        <div className="mt-16">
          <h2 className="text-2xl font-semibold mb-6">
            {t.news?.allCategories || 'All Categories'}
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {Object.entries(categoryInfo)
              .filter(([key]) => key !== category)
              .map(([key, info]) => (
                <Card key={key} className="hover:shadow-md transition-shadow">
                  <CardHeader className="pb-3">
                    <CardTitle className="flex items-center gap-3 text-lg">
                      <span className="text-2xl">{info.icon}</span>
                      <span>
                        {t.news?.categories?.[key as NewsCategory] || info.name}
                      </span>
                    </CardTitle>
                  </CardHeader>
                  <CardContent>
                    <p className="text-sm text-muted-foreground mb-4">
                      {info.description}
                    </p>
                    <Button variant="outline" size="sm" asChild>
                      <Link href={ROUTES.NEWS_CATEGORY(key, validLocale)}>
                        View Articles →
                      </Link>
                    </Button>
                  </CardContent>
                </Card>
              ))}
          </div>
        </div>
      </>
    </NewsPageWrapper>
  )
}

// Generate static params for all categories
export async function generateStaticParams() {
  const categories = Object.keys(categoryInfo)
  const locales = SUPPORTED_LOCALES

  const params = []
  for (const locale of locales) {
    for (const category of categories) {
      params.push({
        locale,
        category
      })
    }
  }

  return params
}
