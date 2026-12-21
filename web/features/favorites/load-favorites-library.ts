import 'server-only'

import { db } from '@/lib/database'
import { ROUTES } from '@/constants/routes'
import type { Locale } from '@/i18n/shared'
import { getCurrentProjectUserDataService } from '@/features/auth/services/project-user-data-service'
import type { UserFavorite } from '@/features/auth/types'
import { getPlatformIdentity } from '@/lib/ring-config-core'

export type FavoriteSource = 'liked' | 'saved'
export type FavoriteObjectType =
  | 'opportunity'
  | 'entity'
  | 'product'
  | 'news'
  | 'person'
  | 'comment'

export type FavoriteLibraryItem = {
  id: string
  source: FavoriteSource
  objectType: FavoriteObjectType
  targetId: string
  title: string
  href: string
  createdAt: string
}

const TITLE_LIMIT = 80

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' ? (value as Record<string, unknown>) : {}
}

function pickTitle(data: Record<string, unknown> | null, fallback: string): string {
  const title = data?.title || data?.name || data?.headline || data?.username
  return typeof title === 'string' && title.trim() ? title.trim() : fallback
}

function objectTypeOf(raw: string): FavoriteObjectType | null {
  if (raw === 'content' || raw === 'news') return 'news'
  if (raw === 'user' || raw === 'person') return 'person'
  if (
    raw === 'opportunity' ||
    raw === 'entity' ||
    raw === 'product' ||
    raw === 'comment'
  ) {
    return raw
  }
  return null
}

function collectionFor(objectType: FavoriteObjectType): string | null {
  if (objectType === 'opportunity') return 'opportunities'
  if (objectType === 'entity') return 'entities'
  if (objectType === 'product') return 'products'
  if (objectType === 'news') return 'news'
  if (objectType === 'person') return 'users'
  if (objectType === 'comment') return 'comments'
  return null
}

function hrefFor(
  locale: Locale,
  objectType: FavoriteObjectType,
  targetId: string,
  data: Record<string, unknown> | null,
): string {
  if (objectType === 'opportunity') return ROUTES.OPPORTUNITY(targetId, locale)
  if (objectType === 'entity') return ROUTES.ENTITY(targetId, locale)
  if (objectType === 'product') return ROUTES.STORE_PRODUCT(targetId, locale)
  if (objectType === 'news') {
    const slug = typeof data?.slug === 'string' && data.slug.trim() ? data.slug : targetId
    return `${ROUTES.NEWS(locale)}/${encodeURIComponent(slug)}`
  }
  if (objectType === 'person') {
    const username = typeof data?.username === 'string' ? data.username.trim() : ''
    return username ? ROUTES.PUBLIC_PROFILE(username, locale) : ''
  }
  return ''
}

function stampOf(value: unknown): string {
  if (value instanceof Date) return value.toISOString()
  if (typeof value === 'string' && value) return value
  return new Date(0).toISOString()
}

async function loadTitles(
  pairs: Array<{ objectType: FavoriteObjectType; targetId: string }>,
): Promise<Map<string, { title: string; data: Record<string, unknown> | null }>> {
  const unique = new Map<string, { objectType: FavoriteObjectType; targetId: string }>()
  for (const pair of pairs) {
    unique.set(`${pair.objectType}:${pair.targetId}`, pair)
  }
  const jobs = [...unique.values()].slice(0, TITLE_LIMIT)
  const found = new Map<string, { title: string; data: Record<string, unknown> | null }>()
  const byCollection = new Map<string, Array<{ objectType: FavoriteObjectType; targetId: string }>>()
  for (const pair of jobs) {
    const collection = collectionFor(pair.objectType)
    const key = `${pair.objectType}:${pair.targetId}`
    if (!collection) {
      found.set(key, { title: pair.targetId, data: null })
      continue
    }
    const bucket = byCollection.get(collection) ?? []
    bucket.push(pair)
    byCollection.set(collection, bucket)
  }

  await Promise.all(
    [...byCollection.entries()].map(async ([collection, group]) => {
      try {
        const result = await db().queryDocs<Record<string, unknown>>({
          collection,
          filters: [{ field: 'id', operator: 'in', value: group.map((pair) => pair.targetId) }],
          pagination: { limit: group.length },
        })
        const rows = result.success && result.data ? result.data : []
        const byId = new Map(rows.map((row) => [String(row.id || ''), asRecord(row)]))
        for (const pair of group) {
          const data = byId.get(pair.targetId) ?? null
          found.set(`${pair.objectType}:${pair.targetId}`, {
            title: pickTitle(data, pair.targetId),
            data,
          })
        }
      } catch {
        for (const pair of group) {
          found.set(`${pair.objectType}:${pair.targetId}`, { title: pair.targetId, data: null })
        }
      }
    }),
  )
  return found
}

export async function loadFavoritesLibrary(
  userId: string,
  locale: Locale,
): Promise<FavoriteLibraryItem[]> {
  const projectSlug = process.env.NEXT_PUBLIC_PROJECT_SLUG || getPlatformIdentity().domain
  const service = getCurrentProjectUserDataService()

  let saved: UserFavorite[] = []
  try {
    saved = await service.getUserFavorites(userId, projectSlug)
  } catch {
    saved = []
  }

  let likes: Record<string, unknown>[] = []
  try {
    const liked = await db().queryDocs<Record<string, unknown>>({
      collection: 'likes',
      filters: [{ field: 'userId', operator: '==', value: userId }],
      pagination: { limit: 200 },
    })
    likes = liked.success && liked.data ? liked.data : []
  } catch {
    likes = []
  }

  const drafts: Array<{
    id: string
    source: FavoriteSource
    objectType: FavoriteObjectType
    targetId: string
    createdAt: string
  }> = []

  for (const row of saved) {
    const record = asRecord(row)
    const objectType = objectTypeOf(String(record.favoriteType || record.favorite_type || ''))
    const targetId = String(record.favoriteId || record.favorite_id || '').trim()
    if (!objectType || !targetId) continue
    drafts.push({
      id: `saved:${objectType}:${targetId}`,
      source: 'saved',
      objectType,
      targetId,
      createdAt: stampOf(record.createdAt || record.created_at),
    })
  }

  for (const row of likes) {
    const objectType = objectTypeOf(String(row.targetType || row.target_type || ''))
    const targetId = String(row.targetId || row.target_id || '').trim()
    if (!objectType || !targetId) continue
    drafts.push({
      id: `liked:${objectType}:${targetId}`,
      source: 'liked',
      objectType,
      targetId,
      createdAt: stampOf(row.createdAt || row.created_at),
    })
  }

  const titles = await loadTitles(drafts)
  return drafts
    .map((draft) => {
      const meta = titles.get(`${draft.objectType}:${draft.targetId}`)
      return {
        ...draft,
        title: meta?.title || draft.targetId,
        href: hrefFor(locale, draft.objectType, draft.targetId, meta?.data ?? null),
      }
    })
    .sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1))
}
