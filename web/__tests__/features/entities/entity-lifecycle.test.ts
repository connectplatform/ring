// @ts-nocheck
import { describe, expect, it } from '@jest/globals'
import {
  isEntityDeleted,
  notDeletedEntityFilter,
  ENTITY_STATUS_DELETED,
  restoreEntityPatch,
  markEntityDeletedPatch,
} from '@/features/entities/lib/entity-lifecycle'

describe('entity-lifecycle', () => {
  it('detects explicitly deleted entities', () => {
    expect(isEntityDeleted({ status: 'deleted' })).toBe(true)
    expect(isEntityDeleted({ status: 'active' })).toBe(false)
    expect(isEntityDeleted({})).toBe(false)
    expect(isEntityDeleted(null)).toBe(false)
    expect(isEntityDeleted(undefined)).toBe(false)
  })

  it('notDeletedEntityFilter uses null-safe negation', () => {
    const filter = notDeletedEntityFilter()
    expect(filter.field).toBe('status')
    expect(filter.operator).toBe('!=')
    expect(filter.value).toBe(ENTITY_STATUS_DELETED)
    expect(filter.missingMatches).toBe(true)
  })

  it('markEntityDeletedPatch stamps actor and time', () => {
    const patch = markEntityDeletedPatch('user-1')
    expect(patch.status).toBe('deleted')
    expect(patch.deletedBy).toBe('user-1')
    expect(typeof patch.deletedAt).toBe('string')
    expect(new Date(patch.deletedAt!).getTime()).toBeLessThanOrEqual(Date.now())
    expect(patch.lastUpdatedBy).toBe('user-1')
    expect(typeof patch.lastUpdated).toBe('string')
  })

  it('restoreEntityPatch clears the deletion markers', () => {
    const patch = restoreEntityPatch('user-2')
    expect(patch.status).toBe('active')
    expect(patch.deletedAt).toBeNull()
    expect(patch.deletedBy).toBeNull()
    expect(patch.lastUpdatedBy).toBe('user-2')
    expect(typeof patch.lastUpdated).toBe('string')
  })
})
