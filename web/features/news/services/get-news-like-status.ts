import { auth } from '@/auth'
import { db } from '@/lib/database'
import { findLikeRow } from '@/features/interactions/services/like-service'

/**
 * Gets the like status for a news article for the current authenticated user.
 *
 * Unifies on the `likes` collection (targetType 'news', camelCase fields with
 * a snake_case fallback) so /favorites, which reads `likes`, automatically
 * reflects liked articles. The like counter still comes from the news doc.
 */
export async function getNewsLikeStatus(newsId: string): Promise<{ likeCount: number; isLiked: boolean }> {
  try {
    const session = await auth()

    const newsResult = await db().readDoc<{ likes?: number }>('news', newsId)

    if (!newsResult.success || !newsResult.data) {
      throw new Error('News article not found')
    }

    const likeCount = newsResult.data.likes ?? 0

    let isLiked = false
    if (session?.user?.id) {
      const existingLike = await findLikeRow(session.user.id, newsId, 'news')
      if (existingLike) {
        isLiked = true
      } else {
        // Legacy fallback: pre-unification likes written by the old
        // /api/news/[id]/like route live in `news_likes` (snake_case).
        try {
          const legacy = await db().queryDocs({
            collection: 'news_likes',
            filters: [
              { field: 'news_id', operator: '==', value: newsId },
              { field: 'user_id', operator: '==', value: session.user.id },
            ],
            pagination: { limit: 1 },
          })
          isLiked = legacy.success && !!legacy.data && legacy.data.length > 0
        } catch {
          isLiked = false
        }
      }
    }

    return { likeCount, isLiked }
  } catch (error) {
    console.error('Services: getNewsLikeStatus - Error:', error)
    throw error instanceof Error ? error : new Error('An unknown error occurred while fetching news like status')
  }
}
