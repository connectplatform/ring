import 'server-only'

import { z } from 'zod'
import { db } from '@/lib/database'
import { syncEntityDiscovery } from '@/features/entities/lib/entity-mutation-sync'
import { submittedEntityType } from '@/features/entities/lib/entity-directory-presentation'
import { getEntityTypeIds } from '@/features/entities/presets'
import {
  AdminEntityNotFoundError,
  AdminEntityValidationError,
  requireActiveUser,
  requireEntityAdmin,
} from '@/features/admin/entities/services/admin-entity-access'

/**
 * Admin create / update of an entity profile.
 *
 * Allowed fields = every field of the member edit page, plus `visibility` and `geo`.
 * Owner, representatives, moderation and verification are managed by dedicated endpoints.
 */

const entityVisibilityValues = ['public', 'subscriber', 'member', 'confidential'] as const

const galleryImageSchema = z.object({
  url: z.string().trim().min(1),
  description: z.string().optional(),
  derivatives: z.record(z.string(), z.unknown()).optional(),
})

export const adminEntityProfileSchema = z
  .object({
    name: z.string().trim().min(1, 'Name is required').max(200),
    type: z.string().trim().min(1, 'Type is required'),
    shortDescription: z.string().trim().min(1, 'Short description is required').max(1000),
    fullDescription: z.string().trim().max(50000).optional(),
    location: z.string().trim().max(500).optional(),
    parentEntityId: z.string().trim().optional().nullable(),
    website: z.string().trim().max(500).optional(),
    contactEmail: z.string().trim().max(200).optional(),
    tags: z.array(z.string().trim().min(1).max(50)).max(30).optional(),
    isConfidential: z.boolean().optional(),
    visibility: z.enum(entityVisibilityValues).optional(),
    /** `null` clears the logo; omitted leaves it untouched. */
    logo: z.string().trim().nullable().optional(),
    /** `[]` clears the gallery; omitted leaves it untouched. */
    gallery: z.array(galleryImageSchema).max(30).nullable().optional(),
    geo: z
      .object({
        lat: z.number(),
        lng: z.number(),
        address: z.string().optional(),
      })
      .nullable()
      .optional(),
  })
  .strict()

export type AdminEntityProfileInput = z.infer<typeof adminEntityProfileSchema>

export const adminEntityCreateSchema = adminEntityProfileSchema
  .extend({
    ownerId: z.string().trim().min(1, 'Owner is required'),
    /** Content locale of the entity (defaults to the admin console locale). */
    locale: z.string().trim().min(2).max(10).optional(),
    representatives: z
      .array(z.object({ userId: z.string().trim().min(1), role: z.enum(['ADMIN', 'MEMBER', 'warehouse-manager']) }).strict())
      .max(50)
      .optional(),
  })
  .strict()

export type AdminEntityCreateInput = z.infer<typeof adminEntityCreateSchema>

export type EntityMemberRoleValue = 'OWNER' | 'ADMIN' | 'MEMBER' | 'warehouse-manager'

type EntityRow = Record<string, unknown> & { id: string }

/** Parse + field-validate; throws `AdminEntityValidationError` with a field map. */
function parseWithFields<T>(schema: z.ZodType<T>, body: unknown): T {
  const parsed = schema.safeParse(body)
  if (!parsed.success) {
    const fields: Record<string, string> = {}
    for (const issue of parsed.error.issues) {
      const key = issue.path.join('.') || 'form'
      if (!fields[key]) fields[key] = issue.message
    }
    throw new AdminEntityValidationError('Invalid entity data', fields)
  }
  return parsed.data
}

function validateContactFields(input: AdminEntityProfileInput): void {
  if (input.website && !/^https?:\/\/.+/.test(input.website)) {
    throw new AdminEntityValidationError('Invalid entity data', { website: 'Website must be a valid URL' })
  }
  if (input.contactEmail && !/\S+@\S+\.\S+/.test(input.contactEmail)) {
    throw new AdminEntityValidationError('Invalid entity data', {
      contactEmail: 'Please enter a valid email address',
    })
  }
}

/** The type must be in the active preset catalog, or already stored on the entity (legacy verticals). */
async function assertEntityType(type: string, storedType: string | undefined): Promise<string> {
  const resolved = submittedEntityType(storedType ?? '', type)
  if (getEntityTypeIds().includes(resolved) || resolved === storedType) return resolved
  throw new AdminEntityValidationError('Invalid entity data', { type: 'Unknown entity type' })
}

async function assertParentEntity(parentEntityId: string | null | undefined, selfId?: string): Promise<void> {
  if (!parentEntityId) return
  if (selfId && parentEntityId === selfId) {
    throw new AdminEntityValidationError('Invalid entity data', { parentEntityId: 'An entity cannot be its own parent' })
  }
  const parent = await db().findDocById<EntityRow>('entities', parentEntityId)
  if (!parent.success || !parent.data || parent.data.status === 'deleted') {
    throw new AdminEntityValidationError('Invalid entity data', { parentEntityId: 'Parent entity not found' })
  }
}

function buildProfilePatch(input: AdminEntityProfileInput, actorId: string): Record<string, unknown> {
  const isConfidential = input.isConfidential ?? false
  const visibility = isConfidential ? 'confidential' : (input.visibility ?? 'public')
  const patch: Record<string, unknown> = {
    name: input.name,
    shortDescription: input.shortDescription,
    fullDescription: input.fullDescription?.trim() ?? '',
    location: input.location?.trim() ?? '',
    website: input.website?.trim() ?? '',
    contactEmail: input.contactEmail?.trim() ?? '',
    tags: input.tags ?? [],
    isConfidential,
    visibility,
    lastUpdatedBy: actorId,
  }
  if (input.parentEntityId !== undefined) {
    patch.parentEntityId = input.parentEntityId || null
  }
  if (input.logo !== undefined) patch.logo = input.logo ?? ''
  if (input.gallery !== undefined) patch.gallery = input.gallery ?? []
  if (input.geo !== undefined) patch.geo = input.geo ?? null
  return patch
}

/** Logo URL replaced or removed — returns the previous logo URL when a file cleanup is needed. */
function replacedLogoUrl(previousLogo: unknown, nextLogo: string | null | undefined): string | null {
  if (nextLogo === undefined) return null
  const previous = typeof previousLogo === 'string' ? previousLogo : ''
  if (previous && previous !== nextLogo) return previous
  return null
}

export async function createAdminEntity(body: unknown): Promise<{ entity: EntityRow }> {
  const actorId = await requireEntityAdmin()
  const input = parseWithFields(adminEntityCreateSchema, body)
  validateContactFields(input)
  const type = await assertEntityType(input.type, undefined)
  await assertParentEntity(input.parentEntityId)

  await requireActiveUser(input.ownerId)
  const representatives = input.representatives ?? []
  for (const representative of representatives) {
    if (representative.userId !== input.ownerId) await requireActiveUser(representative.userId)
  }

  const now = new Date().toISOString()
  const memberRoles: Record<string, EntityMemberRoleValue> = { [input.ownerId]: 'OWNER' }
  const members = new Set<string>([input.ownerId])
  for (const representative of representatives) {
    if (representative.userId === input.ownerId) continue
    members.add(representative.userId)
    memberRoles[representative.userId] = representative.role
  }

  const patch = buildProfilePatch(input, actorId)
  const data = {
    ...patch,
    type,
    addedBy: input.ownerId,
    dateAdded: now,
    lastUpdated: now,
    status: 'active',
    opportunities: [],
    members: [...members],
    memberRoles,
    locale: input.locale ?? 'en',
  }

  const result = await db().createDoc('entities', data)
  if (!result.success || !result.data) {
    throw result.error || new Error('Failed to create entity')
  }
  const entity = result.data as unknown as EntityRow
  await syncEntityDiscovery({ entityId: entity.id, event: 'created', snippet: { ...data, id: entity.id } })
  return { entity }
}

export async function updateAdminEntity(entityId: string, body: unknown): Promise<{ entity: EntityRow }> {
  const actorId = await requireEntityAdmin()
  const input = parseWithFields(adminEntityProfileSchema, body)
  validateContactFields(input)

  const existing = await db().findDocById<EntityRow>('entities', entityId)
  if (!existing.success || !existing.data) {
    throw new AdminEntityNotFoundError(entityId)
  }
  const row = existing.data

  const type = await assertEntityType(input.type, String(row.type ?? ''))
  await assertParentEntity(input.parentEntityId, entityId)

  const patch = buildProfilePatch(input, actorId)
  patch.type = type
  // Keep an already-confidential record confidential unless the admin explicitly lowers the flag.
  if (input.isConfidential === undefined && row.isConfidential === true) {
    patch.isConfidential = true
    if (input.visibility === undefined) patch.visibility = row.visibility ?? 'confidential'
  }

  const result = await db().updateDoc('entities', entityId, patch, { merge: true })
  if (!result.success) {
    throw result.error || new Error('Failed to update entity')
  }

  const replacedLogo = replacedLogoUrl(row.logo, input.logo)
  if (replacedLogo) {
    const { deleteReplacedFileUrl } = await import('@/lib/file/delete-replaced-file')
    await deleteReplacedFileUrl(replacedLogo, input.logo ?? '')
  }
  if (input.gallery !== undefined) {
    const { deleteRemovedGalleryFiles } = await import('@/lib/file/delete-replaced-file')
    const savedLogo = input.logo !== undefined ? input.logo ?? '' : row.logo
    await deleteRemovedGalleryFiles(row.gallery, input.gallery, [
      typeof savedLogo === 'string' ? savedLogo : '',
      typeof row.storeLogo === 'string' ? row.storeLogo : '',
    ])
  }

  const fresh = await db().findDocById<EntityRow>('entities', entityId)
  const entity = (fresh.success && fresh.data ? fresh.data : { ...row, ...patch, id: entityId }) as EntityRow
  await syncEntityDiscovery({ entityId, event: 'updated', snippet: entity })
  return { entity }
}
