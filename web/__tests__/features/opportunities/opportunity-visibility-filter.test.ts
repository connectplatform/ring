// @ts-nocheck
import { describe, expect, it } from '@jest/globals'
import { assertKnownUserRole, UserRolesArray } from '@/features/auth/user-role'
import {
  buildOpportunityStatusFilters,
  buildOpportunityVisibilityFilters,
  canViewOpportunity,
  getAllowedVisibilityValues,
} from '@/features/opportunities/lib/opportunity-visibility-filter'
import { buildOpportunityListFilters } from '@/features/opportunities/lib/opportunity-list-query'

jest.mock('@/lib/database', () => ({ db: jest.fn() }))

describe('opportunity-visibility-filter', () => {
  it('subscriber sees public and subscriber visibility only', () => {
    expect(getAllowedVisibilityValues(UserRolesArray.subscriber)).toEqual([
      'public',
      'subscriber',
    ])
  })

  it('admin has unrestricted visibility list', () => {
    expect(getAllowedVisibilityValues(UserRolesArray.admin)).toBeNull()
  })

  it('subscriber cannot view member-only opportunity by id', () => {
    expect(
      canViewOpportunity(
        { visibility: 'member', isConfidential: false },
        { userRole: UserRolesArray.subscriber },
      ),
    ).toBe(false)
  })

  it('member can view member visibility opportunity', () => {
    expect(
      canViewOpportunity(
        { visibility: 'member', isConfidential: false, status: 'active' },
        { userRole: UserRolesArray.member },
      ),
    ).toBe(true)
  })

  it('non-confidential role cannot view confidential opportunity', () => {
    expect(
      canViewOpportunity(
        { visibility: 'public', isConfidential: true },
        { userRole: UserRolesArray.member },
      ),
    ).toBe(false)
  })

  it('buildOpportunityVisibilityFilters excludes confidential rows for subscribers', () => {
    const filters = buildOpportunityVisibilityFilters(UserRolesArray.subscriber)
    expect(filters).toEqual(
      expect.arrayContaining([
        { field: 'visibility', operator: 'in', value: ['public', 'subscriber'] },
        { field: 'isConfidential', operator: '==', value: false },
      ]),
    )
  })

  describe('lifecycle status gate (guest/non-owner by-id)', () => {
    const publicRow = { visibility: 'public', isConfidential: false, createdBy: 'owner-1' }

    it.each(['draft', 'archived', undefined, ''])('guest cannot open a %s public opportunity', (status) => {
      expect(
        canViewOpportunity({ ...publicRow, status }, { userRole: UserRolesArray.visitor }),
      ).toBe(false)
    })

    it.each(['active', 'pending', 'closed', 'expired'])('guest can open a %s public opportunity', (status) => {
      expect(
        canViewOpportunity({ ...publicRow, status }, { userRole: UserRolesArray.visitor }),
      ).toBe(true)
    })

    it('guest still cannot open member or confidential rows even when active', () => {
      expect(
        canViewOpportunity(
          { ...publicRow, visibility: 'member', status: 'active' },
          { userRole: UserRolesArray.visitor },
        ),
      ).toBe(false)
      expect(
        canViewOpportunity(
          { ...publicRow, isConfidential: true, status: 'active' },
          { userRole: UserRolesArray.visitor },
        ),
      ).toBe(false)
    })

    it('non-owner member cannot open a draft, owner and admin can', () => {
      const draft = { ...publicRow, status: 'draft' }
      expect(canViewOpportunity(draft, { userRole: UserRolesArray.member, userId: 'other' })).toBe(false)
      expect(canViewOpportunity(draft, { userRole: UserRolesArray.member, userId: 'owner-1' })).toBe(true)
      expect(canViewOpportunity(draft, { userRole: UserRolesArray.admin, userId: 'admin-1' })).toBe(true)
    })
  })

  describe('list filters run in SQL before LIMIT', () => {
    it('guest list filters carry visibility, confidentiality and status', () => {
      const filters = buildOpportunityListFilters({ userRole: UserRolesArray.visitor })
      expect(filters).toEqual(
        expect.arrayContaining([
          { field: 'visibility', operator: 'in', value: ['public'] },
          { field: 'isConfidential', operator: '==', value: false },
          { field: 'status', operator: 'not-in', value: ['draft', 'archived'] },
        ]),
      )
    })

    it('platform admins get no status restriction', () => {
      expect(buildOpportunityStatusFilters(UserRolesArray.admin)).toEqual([])
      expect(buildOpportunityStatusFilters(UserRolesArray.member)).toEqual([
        { field: 'status', operator: 'not-in', value: ['draft', 'archived'] },
      ])
    })
  })
})
