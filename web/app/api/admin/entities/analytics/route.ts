import { NextRequest, NextResponse, connection } from 'next/server'
import { getAdminEntityAnalytics } from '@/features/admin/entities/services/admin-entity-analytics'
import { toAdminEntityErrorResponse } from '@/features/admin/entities/services/admin-entity-http'

/** GET /api/admin/entities/analytics?range=7d|30d */
export async function GET(request: NextRequest) {
  await connection()
  try {
    const range = request.nextUrl.searchParams.get('range') === '7d' ? '7d' : '30d'
    const analytics = await getAdminEntityAnalytics(range)
    return NextResponse.json({ success: true, analytics })
  } catch (error) {
    return toAdminEntityErrorResponse(error, 'Failed to load entity analytics')
  }
}
