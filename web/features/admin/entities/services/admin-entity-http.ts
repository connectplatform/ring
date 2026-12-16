import { NextResponse } from 'next/server'
import { EntityDependencyError } from '@/features/entities/services/delete-entity'
import {
  AdminEntityAccessError,
  AdminEntityNotFoundError,
  AdminEntityValidationError,
} from '@/features/admin/entities/services/admin-entity-access'

/** Map admin-entity service errors to HTTP responses. */
export function toAdminEntityErrorResponse(error: unknown, fallback: string): NextResponse {
  if (error instanceof AdminEntityAccessError) {
    const unauthorized = error.message === 'Authentication required'
    return NextResponse.json({ error: error.message }, { status: unauthorized ? 401 : 403 })
  }
  if (error instanceof AdminEntityNotFoundError) {
    return NextResponse.json({ error: error.message }, { status: 404 })
  }
  if (error instanceof AdminEntityValidationError) {
    return NextResponse.json(
      { error: error.message, fields: error.fields ?? {} },
      { status: 400 },
    )
  }
  if (error instanceof EntityDependencyError) {
    return NextResponse.json(
      { error: error.message, dependencies: error.dependencies, code: 'ENTITY_HAS_DEPENDENCIES' },
      { status: 409 },
    )
  }
  console.error(`[admin entities] ${fallback}:`, error)
  return NextResponse.json({ error: fallback }, { status: 500 })
}
