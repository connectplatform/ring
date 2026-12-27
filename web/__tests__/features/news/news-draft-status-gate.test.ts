import { describe, expect, it } from '@jest/globals'
import { UserRolesArray } from '@/features/auth/user-role'
import {
  canPreviewUnpublishedNewsArticle,
  canViewBlogArticle,
  canViewNewsArticle,
  isPublishedNewsStatus,
} from '@/features/news/lib/news-visibility-filter'

const draft = { visibility: 'public', status: 'draft', authorId: 'author-1' }

describe('news publication-status gate', () => {
  it('treats only published (or missing) status as public', () => {
    expect(isPublishedNewsStatus('published')).toBe(true)
    expect(isPublishedNewsStatus(undefined)).toBe(true)
    expect(isPublishedNewsStatus(null)).toBe(true)
    for (const s of ['draft', 'archived', 'deleted', 'pending']) {
      expect(isPublishedNewsStatus(s)).toBe(false)
    }
  })

  it.each(['draft', 'archived', 'deleted'])('anonymous visitor cannot open a %s public article', (status) => {
    expect(
      canViewNewsArticle({ ...draft, status }, { userRole: UserRolesArray.visitor }),
    ).toBe(false)
    expect(canViewNewsArticle({ ...draft, status }, {})).toBe(false)
  })

  it.each([UserRolesArray.subscriber, UserRolesArray.member])(
    'signed-in %s who is not the author cannot open a draft',
    (role) => {
      expect(canViewNewsArticle(draft, { userRole: role, userId: 'someone-else' })).toBe(false)
    },
  )

  it('the author can preview their own draft, archived and deleted posts', () => {
    for (const status of ['draft', 'archived', 'deleted']) {
      expect(
        canViewNewsArticle({ ...draft, status }, { userRole: UserRolesArray.member, userId: 'author-1' }),
      ).toBe(true)
    }
  })

  it.each([UserRolesArray.admin, UserRolesArray.superadmin])('%s can preview any draft', (role) => {
    expect(canViewNewsArticle(draft, { userRole: role, userId: 'admin-1' })).toBe(true)
  })

  it('published articles keep the existing visibility ladder', () => {
    expect(
      canViewNewsArticle({ visibility: 'public', status: 'published', authorId: 'a1' }, { userRole: UserRolesArray.visitor }),
    ).toBe(true)
    expect(
      canViewNewsArticle({ visibility: 'member', status: 'published', authorId: 'a1' }, { userRole: UserRolesArray.visitor }),
    ).toBe(false)
  })

  it('blog surface hides drafts from the public but not from author or admin', () => {
    const blogDraft = { visibility: 'blog-only', status: 'draft', authorId: 'author-1' }
    expect(canViewBlogArticle(blogDraft, { userRole: UserRolesArray.visitor })).toBe(false)
    expect(canViewBlogArticle(blogDraft, { userRole: UserRolesArray.member, userId: 'author-1' })).toBe(true)
    expect(canViewBlogArticle(blogDraft, { userRole: UserRolesArray.admin })).toBe(true)
    expect(
      canViewBlogArticle({ ...blogDraft, status: 'published' }, { userRole: UserRolesArray.visitor }),
    ).toBe(true)
  })

  it('preview helper: empty author id never matches an empty viewer id', () => {
    expect(canPreviewUnpublishedNewsArticle({ authorId: '' }, { userId: '', userRole: UserRolesArray.member })).toBe(false)
  })
})
