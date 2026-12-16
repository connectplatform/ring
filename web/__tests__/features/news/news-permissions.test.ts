// @ts-nocheck
import { describe, expect, it } from '@jest/globals'
import { UserRolesArray } from '@/features/auth/user-role'
import {
  assertNewsVisibilityPatch,
  canCreateNewsArticle,
  canSetNewsVisibility,
} from '@/features/news/lib/news-permissions'

describe('news-permissions', () => {
  it('member can create news', () => {
    expect(canCreateNewsArticle(UserRolesArray.member)).toBe(true)
  })

  it('subscriber cannot create news', () => {
    expect(canCreateNewsArticle(UserRolesArray.subscriber)).toBe(false)
  })

  it('member can set member visibility but not confidential', () => {
    expect(canSetNewsVisibility(UserRolesArray.member, 'member')).toBe(true)
    expect(canSetNewsVisibility(UserRolesArray.member, 'confidential')).toBe(false)
  })

  it('admin can set site-wide visibility', () => {
    expect(canSetNewsVisibility(UserRolesArray.admin, 'site-wide')).toBe(true)
  })

  it('assertNewsVisibilityPatch rejects member confidential escalation', () => {
    expect(() =>
      assertNewsVisibilityPatch(UserRolesArray.member, { visibility: 'confidential' }),
    ).toThrow(/cannot set this news visibility/)
  })
})
