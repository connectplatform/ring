// @ts-nocheck
import { describe, expect, it } from '@jest/globals'
import { UserRolesArray } from '@/features/auth/user-role'
import {
  buildEntityVisibilityFilters,
  canViewEntity,
  getAllowedEntityVisibilityValues,
  isEntityVisibleInDiscovery,
} from '@/features/entities/lib/entity-visibility-filter'
import { isEntityDeleted, notDeletedEntityFilter } from '@/features/entities/lib/entity-lifecycle'

describe('entity-visibility-filter', () => {
  it('subscriber sees public and subscriber visibility only', () => {
    expect(getAllowedEntityVisibilityValues(UserRolesArray.subscriber)).toEqual([
      'public',
      'subscriber',
    ])
  })

  it('admin has unrestricted visibility list', () => {
    expect(getAllowedEntityVisibilityValues(UserRolesArray.admin)).toBeNull()
  })

  it('subscriber cannot view member-only entity by id', () => {
    expect(
      canViewEntity(
        { visibility: 'member', isConfidential: false },
        { userRole: UserRolesArray.subscriber },
      ),
    ).toBe(false)
  })

  it('member can view member visibility entity', () => {
    expect(
      canViewEntity(
        { visibility: 'member', isConfidential: false },
        { userRole: UserRolesArray.member },
      ),
    ).toBe(true)
  })

  it('non-confidential role cannot view confidential entity', () => {
    expect(
      canViewEntity(
        { visibility: 'public', isConfidential: true },
        { userRole: UserRolesArray.member },
      ),
    ).toBe(false)
  })

  it('buildEntityVisibilityFilters excludes confidential rows for subscribers', () => {
    const filters = buildEntityVisibilityFilters(UserRolesArray.subscriber)
    expect(filters).toEqual(
      expect.arrayContaining([
        { field: 'visibility', operator: 'in', value: ['public', 'subscriber'] },
        { field: 'isConfidential', operator: '==', value: false },
      ]),
    )
  })

  it('globally blocked entity hidden from subscriber in discovery', () => {
    expect(
      isEntityVisibleInDiscovery(
        {
          id: 'e1',
          visibility: 'public',
          isConfidential: false,
          moderationStatus: 'blocked',
        } as any,
        { userRole: UserRolesArray.subscriber },
      ),
    ).toBe(false)
  })

  it('admin sees globally blocked entity in discovery', () => {
    expect(
      isEntityVisibleInDiscovery(
        {
          id: 'e1',
          visibility: 'public',
          isConfidential: false,
          moderationStatus: 'blocked',
        } as any,
        { userRole: UserRolesArray.admin },
      ),
    ).toBe(true)
  })
})

describe('entity-lifecycle integration', () => {
  it('deleted entity is detected', () => {
    expect(isEntityDeleted({ status: 'deleted' })).toBe(true)
    expect(isEntityDeleted({ status: 'active' })).toBe(false)
  })

  it('visibility filters exclude deleted entities by default', () => {
    const filters = buildEntityVisibilityFilters(UserRolesArray.subscriber)
    expect(filters.some((f) => f.field === 'status' && f.missingMatches === true)).toBe(true)
    expect(filters.some((f) => f.operator === '!=' && f.value === 'deleted')).toBe(true)
  })

  it('canViewEntity returns false for deleted entity', () => {
    expect(
      canViewEntity(
        { id: 'e1', visibility: 'public', status: 'deleted' } as any,
        { userRole: UserRolesArray.admin },
      ),
    ).toBe(false)
  })

  it('deleted entity hidden from discovery even for admin', () => {
    expect(
      isEntityVisibleInDiscovery(
        { id: 'e1', visibility: 'public', status: 'deleted' } as any,
        { userRole: UserRolesArray.admin },
      ),
    ).toBe(false)
  })
})
