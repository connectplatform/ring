import { NextRequest, NextResponse, connection } from 'next/server'
import { setEntityRepresentatives } from '@/features/admin/entities/services/admin-entity-representatives'
import { toAdminEntityErrorResponse } from '@/features/admin/entities/services/admin-entity-http'

/** PUT /api/admin/entities/[id]/representatives — replace the representative list. */
export async function PUT(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  await connection()
  try {
    const { id } = await params
    const result = await setEntityRepresentatives(id, await request.json())
    return NextResponse.json({ success: true, ...result })
  } catch (error) {
    return toAdminEntityErrorResponse(error, 'Failed to update representatives')
  }
}
