import { NextRequest, NextResponse, connection } from 'next/server'
import { transferEntityOwnership } from '@/features/admin/entities/services/admin-entity-representatives'
import { toAdminEntityErrorResponse } from '@/features/admin/entities/services/admin-entity-http'

/** POST /api/admin/entities/[id]/transfer-owner — move ownership to another user. */
export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  await connection()
  try {
    const { id } = await params
    const result = await transferEntityOwnership(id, await request.json())
    return NextResponse.json({ success: true, ...result })
  } catch (error) {
    return toAdminEntityErrorResponse(error, 'Failed to transfer ownership')
  }
}
