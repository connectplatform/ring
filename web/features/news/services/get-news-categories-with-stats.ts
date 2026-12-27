import 'server-only'

import { cache } from 'react'
import { db } from '@/lib/database'
import { getCategories } from '@/features/news/services/news-category-service'
import { logger } from '@/lib/logger'

/**
 * Category item for the news article category-selector FsModal.
 * Stats are computed server-side so the client widget stays render-only.
 */
export interface NewsCategorySelectorItem {
  id: string
  slug: string
  name: string
  description: string
  color: string
  icon: string
  /** Optional category image (selector widget only; most categories omit it). */
  image?: string
  articleCount: number
  views: number
}

/**
 * All news categories enriched with per-category article counts and view sums.
 *
 * One query over published news docs (minimal projection via queryDocs) feeds
 * the aggregation; React cache() dedupes per request. Never throws — on any
 * failure categories are still returned with zeroed stats so the selector
 * keeps working.
 */
export const getNewsCategoriesWithStats = cache(
  async (): Promise<NewsCategorySelectorItem[]> => {
    const categories = await getCategories()

    const stats = new Map<string, { articleCount: number; views: number }>()
    try {
      const result = await db().queryDocs<Record<string, unknown>>({
        collection: 'news',
        filters: [{ field: 'status', operator: '==', value: 'published' }],
        pagination: { limit: 2000 },
      })
      const rows = result.success && result.data ? result.data : []
      for (const row of rows) {
        const category = String(row.category ?? '').trim()
        if (!category) continue
        const entry = stats.get(category) ?? { articleCount: 0, views: 0 }
        entry.articleCount += 1
        entry.views += Number(row.views) || 0
        stats.set(category, entry)
      }
    } catch (error) {
      logger.warn('getNewsCategoriesWithStats: stats query failed', {
        error: error instanceof Error ? error.message : error,
      })
    }

    return categories.map((category) => {
      const entry = stats.get(category.id) ?? stats.get(category.slug) ?? {
        articleCount: 0,
        views: 0,
      }
      return {
        id: category.id,
        slug: category.slug ?? category.id,
        name: category.name,
        description: category.description,
        color: category.color,
        icon: category.icon,
        image: category.image,
        articleCount: entry.articleCount,
        views: entry.views,
      }
    })
  },
)
