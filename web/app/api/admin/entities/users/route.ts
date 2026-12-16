import { NextRequest, NextResponse, connection } from 'next/server'
import { z } from 'zod'
import { searchAdminEntityUsers } from '@/features/admin/entities/services/admin-user-search'
import { toAdminEntityErrorResponse } from '@/features/admin/entities/services/admin-entity-http'

const schema = z.object({
  q: z.string().trim().min(2).max(64),
  limit: z.coerce.number().int().min(1).max(20).optional(),
})

/** GET /api/admin/entities/users?q= — owner / representative picker. */
export async function GET(request: NextRequest) {
  await connection()
  try {
    const parsed = schema.safeParse(Object.fromEntries(request.nextUrl.searchParams))
    if (!parsed.success) {
      return NextResponse.json({ success: true, users: [] })
    }
    const users = await searchAdminEntityUsers(parsed.data.q, parsed.data.limit)
    return NextResponse.json({ success: true, users })
  } catch (error) {
    return toAdminEntityErrorResponse(error, 'Failed to search users')
  }
}
