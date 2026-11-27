import { UserRolesArray } from '@/features/auth/user-role'
import { canViewBlogArticle, canViewNewsArticle } from '@/features/news/lib/news-visibility-filter'

const base = { id: 'a1', authorId: 'author-1', status: 'published' }

describe('canViewBlogArticle (/{username}/{slug})', () => {
  it('guests see public, site-wide and blog-only posts', () => {
    for (const visibility of ['public', 'site-wide', 'blog-only', undefined]) {
      expect(canViewBlogArticle({ ...base, visibility }, { userRole: null })).toBe(true)
    }
  })

  it('guests cannot see subscriber, member or confidential posts', () => {
    for (const visibility of ['subscriber', 'member', 'confidential']) {
      expect(canViewBlogArticle({ ...base, visibility }, { userRole: null })).toBe(false)
    }
  })

  it('follows the role ladder for signed-in readers', () => {
    expect(canViewBlogArticle({ ...base, visibility: 'subscriber' }, { userRole: UserRolesArray.subscriber, userId: 'x' })).toBe(true)
    expect(canViewBlogArticle({ ...base, visibility: 'member' }, { userRole: UserRolesArray.subscriber, userId: 'x' })).toBe(false)
    expect(canViewBlogArticle({ ...base, visibility: 'member' }, { userRole: UserRolesArray.member, userId: 'x' })).toBe(true)
    expect(canViewBlogArticle({ ...base, visibility: 'confidential' }, { userRole: UserRolesArray.member, userId: 'x' })).toBe(false)
  })

  it('author and platform admins always see the post', () => {
    expect(canViewBlogArticle({ ...base, visibility: 'confidential' }, { userRole: UserRolesArray.subscriber, userId: 'author-1' })).toBe(true)
    expect(canViewBlogArticle({ ...base, visibility: 'confidential' }, { userRole: UserRolesArray.admin, userId: 'adm' })).toBe(true)
  })

  it('blog-only stays off the main news surface for other readers', () => {
    expect(canViewNewsArticle({ ...base, visibility: 'blog-only' }, { userRole: UserRolesArray.member, userId: 'x' })).toBe(false)
  })
})
