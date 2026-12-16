import { NextRequest, NextResponse, connection } from 'next/server'
import { auth } from '@/auth'
import { db } from '@/lib/database'
import { deleteEntity, EntityDependencyError } from '@/features/entities/services/delete-entity'
import { restoreEntity } from '@/features/entities/services/restore-entity'
import { getAdminEntity } from '@/features/admin/entities/services/admin-list-entities'
import { updateAdminEntity } from '@/features/admin/entities/services/admin-upsert-entity'
import { notifyEntityOwner } from '@/features/admin/entities/services/notify-entity-owner'
import { toAdminEntityErrorResponse } from '@/features/admin/entities/services/admin-entity-http'

type Ctx = { params: Promise<{ id: string }> }

async function loadEntityRow(id: string): Promise<{ name: string; ownerId: string | null } | null> {
  const result = await db().findDocById<Record<string, unknown>>('entities', id)
  if (!result.success || !result.data) return null
  const ownerId = result.data.addedBy ? String(result.data.addedBy) : null
  return { name: String(result.data.name ?? id), ownerId }
}

/** GET /api/admin/entities/[id] — detail (deleted rows included). */
export async function GET(_request: NextRequest, { params }: Ctx) {
  await connection()
  try {
    const { id } = await params
    const detail = await getAdminEntity(id)
    return NextResponse.json({ success: true, ...detail })
  } catch (error) {
    return toAdminEntityErrorResponse(error, 'Failed to load entity')
  }
}

/** PATCH /api/admin/entities/[id] — update every member-edit field (+ visibility, geo). */
export async function PATCH(request: NextRequest, { params }: Ctx) {
  await connection()
  try {
    const { id } = await params
    const { entity } = await updateAdminEntity(id, await request.json())
    return NextResponse.json({ success: true, entity })
  } catch (error) {
    return toAdminEntityErrorResponse(error, 'Failed to update entity')
  }
}

/** DELETE /api/admin/entities/[id] — soft-delete; 409 when linked records keep the entity in use. */
export async function DELETE(_request: NextRequest, { params }: Ctx) {
  await connection()
  const { id } = await params
  try {
    const session = await auth()
    if (!session?.user?.id) {
      return NextResponse.json({ error: 'Authentication required' }, { status: 401 })
    }
    const row = await loadEntityRow(id)
    await deleteEntity(id)
    if (row) {
      await notifyEntityOwner({
        ownerId: row.ownerId,
        entityId: id,
        entityName: row.name,
        actorUserId: session.user.id,
        event: 'entity_deleted',
      })
    }
    return NextResponse.json({ success: true })
  } catch (error) {
    return toAdminEntityErrorResponse(error, 'Failed to delete entity')
  }
}
