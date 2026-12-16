import { NextRequest, NextResponse, connection } from 'next/server'
import { z } from 'zod'
import { listAdminEntitiesPage } from '@/features/admin/entities/services/admin-list-entities'
import { createAdminEntity } from '@/features/admin/entities/services/admin-upsert-entity'
import { toAdminEntityErrorResponse } from '@/features/admin/entities/services/admin-entity-http'

const listSchema = z.object({
  q: z.string().trim().max(200).optional(),
  type: z.string().trim().max(100).optional(),
  verification: z.enum(['none', 'pending', 'under_review', 'verified', 'rejected']).optional(),
  moderation: z.enum(['active', 'reported', 'under_review', 'blocked']).optional(),
  lifecycle: z.enum(['active', 'deleted', 'all']).optional(),
  ownerId: z.string().trim().max(100).optional(),
  limit: z.coerce.number().int().min(1).max(100).optional(),
  offset: z.coerce.number().int().min(0).optional(),
})

/** GET /api/admin/entities — admin directory (supports the Deleted view via ?lifecycle=deleted). */
export async function GET(request: NextRequest) {
  await connection()
  try {
    const query = listSchema.safeParse(Object.fromEntries(request.nextUrl.searchParams))
    if (!query.success) {
      return NextResponse.json({ error: 'Invalid query', details: query.error.issues }, { status: 400 })
    }
    const { limit, offset, ...filters } = query.data
    const page = await listAdminEntitiesPage({ limit, offset, filters })
    return NextResponse.json({ success: true, ...page })
  } catch (error) {
    return toAdminEntityErrorResponse(error, 'Failed to load entities')
  }
}

/** POST /api/admin/entities — create an entity with an explicit owner. */
export async function POST(request: NextRequest) {
  await connection()
  try {
    const body = await request.json()
    const { entity } = await createAdminEntity(body)
    return NextResponse.json({ success: true, entity }, { status: 201 })
  } catch (error) {
    return toAdminEntityErrorResponse(error, 'Failed to create entity')
  }
}
