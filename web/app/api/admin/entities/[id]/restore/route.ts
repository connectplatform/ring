import { NextRequest, NextResponse, connection } from 'next/server'
import { auth } from '@/auth'
import { db } from '@/lib/database'
import { restoreEntity } from '@/features/entities/services/restore-entity'
import { notifyEntityOwner } from '@/features/admin/entities/services/notify-entity-owner'
import { toAdminEntityErrorResponse } from '@/features/admin/entities/services/admin-entity-http'

/** POST /api/admin/entities/[id]/restore — clear the soft-delete marker. */
export async function POST(_request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  await connection()
  const { id } = await params
  try {
    const session = await auth()
    if (!session?.user?.id) {
      return NextResponse.json({ error: 'Authentication required' }, { status: 401 })
    }
    const row = await db().findDocById<Record<string, unknown>>('entities', id)
    await restoreEntity(id)
    if (row.success && row.data) {
      await notifyEntityOwner({
        ownerId: row.data.addedBy ? String(row.data.addedBy) : null,
        entityId: id,
        entityName: String(row.data.name ?? id),
        actorUserId: session.user.id,
        event: 'entity_restored',
      })
    }
    return NextResponse.json({ success: true })
  } catch (error) {
    return toAdminEntityErrorResponse(error, 'Failed to restore entity')
  }
}
