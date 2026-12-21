import { connection, NextResponse } from 'next/server'
import { auth } from '@/auth'
import { recordEntityPageView } from '@/features/analytics/lib/entity-page-analytics'
import {
  EntityAccessDeniedError,
  EntityNotFoundError,
  loadEntityDetail,
} from '@/features/entities/services/get-entity-by-id'
import { RouteHandlerProps } from '@/types/next-page'

/**
 * POST /api/entities/{id}/view
 * Counts a real open of the entity page. The page mounts a client beacon so a
 * prefetched RSC render does not record a visit.
 */
export async function POST(req: Request, context: RouteHandlerProps<{ id: string }>) {
  await connection()
  const { id } = await context.params
  if (!id) {
    return NextResponse.json({ error: 'Invalid ID parameter' }, { status: 400 })
  }

  let locale = ''
  try {
    const body = (await req.json()) as { locale?: unknown }
    if (typeof body?.locale === 'string') locale = body.locale
  } catch {
    locale = ''
  }

  try {
    const entity = await loadEntityDetail(id)
    const session = await auth().catch(() => null)
    if (session?.user?.id && session.user.id === entity.addedBy) {
      return new NextResponse(null, { status: 204 })
    }
    await recordEntityPageView({
      entityId: entity.id,
      ownerId: entity.addedBy,
      locale,
      path: `/entities/${entity.id}`,
    })
    return new NextResponse(null, { status: 204 })
  } catch (error) {
    if (error instanceof EntityNotFoundError || error instanceof EntityAccessDeniedError) {
      return new NextResponse(null, { status: 204 })
    }
    console.warn('entity page view was not recorded', error)
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 })
  }
}
