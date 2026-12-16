import { NextRequest, NextResponse, connection } from 'next/server'
import { z } from 'zod'
import { adminBlockEntity, adminUnblockEntity } from '@/features/entities/services/entity-moderation'
import { toAdminEntityErrorResponse } from '@/features/admin/entities/services/admin-entity-http'

const schema = z.object({
  action: z.enum(['block', 'unblock']),
  reason: z.string().trim().max(500).optional(),
})

/** POST /api/admin/entities/[id]/moderation — global block / unblock. */
export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  await connection()
  try {
    const { id } = await params
    const parsed = schema.safeParse(await request.json())
    if (!parsed.success) {
      return NextResponse.json({ error: 'Invalid moderation payload' }, { status: 400 })
    }
    const result =
      parsed.data.action === 'block'
        ? await adminBlockEntity(id, parsed.data.reason ?? '')
        : await adminUnblockEntity(id)
    return NextResponse.json({ success: true, ...result })
  } catch (error) {
    return toAdminEntityErrorResponse(error, 'Moderation action failed')
  }
}
