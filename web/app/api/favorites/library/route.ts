import { NextResponse, connection } from 'next/server'
import { auth } from '@/auth'
import { routing } from '@/i18n/routing'
import type { Locale } from '@/i18n/shared'
import { loadFavoritesLibrary } from '@/features/favorites/load-favorites-library'

/** Server liked/saved rows, including product hearts in user_favorites. */
export async function GET() {
  await connection()
  const session = await auth()
  if (!session?.user?.id) {
    return NextResponse.json({ error: 'Authentication required' }, { status: 401 })
  }
  const locale = routing.defaultLocale as Locale
  const items = await loadFavoritesLibrary(session.user.id, locale)
  return NextResponse.json({
    items: items.map((item) => ({
      objectType: item.objectType,
      targetId: item.targetId,
    })),
  })
}
