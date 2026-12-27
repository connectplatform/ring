// Like Service - Direct Database operations
// Extracted from API routes to follow Ring's architectural pattern:
// "Server Actions should call services directly; avoid HTTP requests to own API routes"

import { auth } from '@/auth'
import { db } from '@/lib/database'
import { revalidatePath } from 'next/cache'

interface LikeResult {
  success: boolean
  message?: string
  likeCount?: number
  liked?: boolean
  error?: string
}

interface LikeRow {
  id: string
  userId: string
  targetId: string
  targetType: string
}

interface LikableTarget {
  likes?: number
}

/**
 * Legacy-tolerant like-row reader.
 *
 * The `likes` table carries a unique functional index on
 * (data->>'userId', data->>'targetType', data->>'targetId'). Older writers
 * stored rows under different doc ids and/or snake_case JSONB fields
 * (user_id / target_id / target_type), which a camelCase-only query misses —
 * and the missed row then makes the next insert blow up on that unique index
 * ("Failed to update like status"). Read both naming conventions plus the
 * deterministic doc id before deciding whether the like exists.
 */

function pickString(row: Record<string, unknown>, keys: string[]): string {
  for (const key of keys) {
    const value = row[key]
    if (typeof value === 'string' && value) return value
  }
  return ''
}

function normalizeLikeRow(row: Record<string, unknown>): LikeRow | null {
  const id = pickString(row, ['id'])
  const userId = pickString(row, ['userId', 'user_id'])
  const targetId = pickString(row, ['targetId', 'target_id', 'news_id', 'articleId'])
  const targetType = pickString(row, ['targetType', 'target_type'])
  if (!id || !userId || !targetId || !targetType) return null
  return { id, userId, targetId, targetType }
}

export function likeDocId(userId: string, targetType: string, targetId: string): string {
  return `like_${userId}_${targetType}_${targetId}`.slice(0, 255)
}

async function queryLikes(
  filters: Array<{ field: string; operator: '=='; value: string }>,
): Promise<Array<Record<string, unknown>>> {
  const result = await db().queryDocs<Record<string, unknown>>({
    collection: 'likes',
    filters,
    pagination: { limit: 5 },
  })
  return result.success && result.data ? result.data : []
}

export async function findLikeRow(
  userId: string,
  targetId: string,
  targetType: string,
): Promise<LikeRow | null> {  // 1) Current writer convention: camelCase fields.
  const camelRows = await queryLikes([
    { field: 'userId', operator: '==', value: userId },
    { field: 'targetId', operator: '==', value: targetId },
    { field: 'targetType', operator: '==', value: targetType },
  ])
  for (const row of camelRows) {
    const normalized = normalizeLikeRow(row)
    if (normalized) return normalized
  }

  // 2) Legacy snake_case fields.
  const snakeRows = await queryLikes([
    { field: 'user_id', operator: '==', value: userId },
    { field: 'target_id', operator: '==', value: targetId },
    { field: 'target_type', operator: '==', value: targetType },
  ])
  for (const row of snakeRows) {
    const normalized = normalizeLikeRow(row)
    if (normalized) return normalized
  }

  // 3) Deterministic doc id (covers rows whose JSONB fields drifted).
  try {
    const byId = await db().findDocById<Record<string, unknown>>(
      'likes',
      likeDocId(userId, targetType, targetId),
    )
    if (byId.success && byId.data) {
      const normalized = normalizeLikeRow(byId.data as Record<string, unknown>)
      if (normalized) return normalized
    }
  } catch {
    // Doc-id probe is best-effort; fall through to "not found".
  }

  return null
}

function isUniqueViolation(error: unknown): boolean {
  const code =
    typeof error === 'object' && error !== null && 'code' in error
      ? String((error as { code?: unknown }).code)
      : ''
  if (code === '23505') return true
  const message = error instanceof Error ? error.message : String(error ?? '')
  return /duplicate key value|unique constraint/i.test(message)
}

export async function toggleLike(targetId: string, targetType: string): Promise<LikeResult> {
  try {
    const session = await auth()

    if (!session?.user?.id) {
      return {
        success: false,
        error: 'Authentication required'
      }
    }

    if (!targetId || !targetType) {
      return {
        success: false,
        error: 'Target ID and type are required'
      }
    }

    if (!['entity', 'opportunity', 'comment', 'news'].includes(targetType)) {
      return {
        success: false,
        error: 'Invalid target type'
      }
    }

    const userId = session.user.id

    const targetCollection = getTargetCollection(targetType)
    if (!targetCollection) {
      return {
        success: false,
        error: 'Invalid target type'
      }
    }

    const targetDocResult = await db().findDocById<LikableTarget & Record<string, unknown>>(
      targetCollection,
      targetId
    )
    if (!targetDocResult.success || !targetDocResult.data) {
      return {
        success: false,
        error: 'Target not found'
      }
    }

    const existingLike = await findLikeRow(userId, targetId, targetType)
    const isCurrentlyLiked = existingLike !== null

    let finalLikeCount = 0
    let isLiked = false

    try {
      await db().transaction(async (txn) => {
        if (isCurrentlyLiked && existingLike) {
          await txn.delete('likes', existingLike.id)

          const targetDoc = await txn.read<LikableTarget>(targetCollection, targetId)
          const currentLikes = targetDoc?.data?.likes ?? 0

          await txn.update(targetCollection, targetId, {
            likes: Math.max(0, currentLikes - 1),
            updatedAt: new Date()
          })

          finalLikeCount = Math.max(0, currentLikes - 1)
          isLiked = false
        } else {
          const likeId = likeDocId(userId, targetType, targetId)
          await txn.create(
            'likes',
            {
              id: likeId,
              userId,
              targetId,
              targetType,
              createdAt: new Date(),
            },
            { id: likeId },
          )

          const targetDoc = await txn.read<LikableTarget>(targetCollection, targetId)
          const currentLikes = targetDoc?.data?.likes ?? 0

          await txn.update(targetCollection, targetId, {
            likes: currentLikes + 1,
            updatedAt: new Date()
          })

          finalLikeCount = currentLikes + 1
          isLiked = true
        }
      })
    } catch (txnError) {
      // A like row can still pre-exist under an unknown shape (unique index
      // idx_likes_user_target). If so the like already exists — treat the
      // tap as "already liked" instead of surfacing a hard failure.
      if (isUniqueViolation(txnError)) {
        const racedLike = await findLikeRow(userId, targetId, targetType)
        if (racedLike) {
          const targetDocResult = await db().findDocById<LikableTarget>(
            targetCollection,
            targetId,
          )
          return {
            success: true,
            message: 'Liked already',
            likeCount: targetDocResult?.data?.likes ?? 0,
            liked: true,
          }
        }
      }
      throw txnError
    }

    revalidatePath(`/[locale]/${targetType}s/${targetId}`)

    return {
      success: true,
      message: isLiked ? 'Liked successfully' : 'Unliked successfully',
      likeCount: finalLikeCount,
      liked: isLiked
    }
  } catch (error) {
    console.error('Error toggling like:', {
      error: error instanceof Error ? { message: error.message, code: (error as { code?: unknown }).code } : error,
    })
    return {
      success: false,
      error: 'Failed to update like status'
    }
  }
}

export async function getUserLikeStatus(targetId: string, targetType: string): Promise<{
  success: boolean
  liked?: boolean
  error?: string
}> {
  try {
    const session = await auth()

    if (!session?.user?.id) {
      return {
        success: false,
        error: 'Authentication required'
      }
    }

    const userId = session.user.id

    const existingLike = await findLikeRow(userId, targetId, targetType)

    return {
      success: true,
      liked: existingLike !== null
    }
  } catch (error) {
    console.error('Error getting like status:', error)
    return {
      success: false,
      error: 'Failed to get like status'
    }
  }
}

function getTargetCollection(targetType: string): string | null {
  switch (targetType) {
    case 'news':
      return 'news'
    case 'entity':
      return 'entities'
    case 'opportunity':
      return 'opportunities'
    case 'comment':
      return 'comments'
    default:
      return null
  }
}
