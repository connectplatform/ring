/**
 * @jest-environment node
 */
const queryDocs = jest.fn()
const authMock = jest.fn()

jest.mock('next/navigation', () => ({
  notFound: () => {
    throw new Error('NEXT_NOT_FOUND')
  },
}))
jest.mock('next/server', () => ({ connection: jest.fn(async () => undefined), after: jest.fn() }))
jest.mock('next-intl/server', () => ({ setRequestLocale: jest.fn() }))
jest.mock('@/lib/database', () => ({ db: () => ({ queryDocs }) }))
jest.mock('@/auth', () => ({ auth: () => authMock() }))
jest.mock('@/lib/seo-metadata', () => ({ buildLocalizedMetadata: jest.fn((x: unknown) => x) }))
jest.mock('@/features/mood-player/components/register-mood-player-elements', () => ({ RegisterMoodPlayerElements: () => null }))
jest.mock('@/features/news/components/revise-article-button', () => ({ ReviseArticleButton: () => null }))
jest.mock('@/features/news/lib/news-markdown-view', () => ({ NewsMarkdownView: () => null }))
jest.mock('@/features/curtain/components/curtain-page-context', () => ({ CurtainPageProvider: ({ children }: { children: unknown }) => children }))

import BlogArticlePage, { generateMetadata } from '@/app/[locale]/[username]/[slug]/page'

function articleRow(visibility: string) {
  return {
    id: 'news-1',
    title: 'Members only plan',
    slug: 'plan',
    content: 'secret body',
    excerpt: 'secret excerpt',
    authorId: 'author-1',
    authorName: 'Author',
    blogUsername: 'author',
    locale: 'en',
    status: 'published',
    visibility,
  }
}

const params = Promise.resolve({ locale: 'en', username: 'author', slug: 'plan' })

describe('/{username}/{slug} enforces article visibility', () => {
  beforeEach(() => {
    queryDocs.mockReset()
    authMock.mockReset()
  })

  it('404s a member-only post for a guest and hides its title from metadata', async () => {
    queryDocs.mockResolvedValue({ success: true, data: [articleRow('member')] })
    authMock.mockResolvedValue(null)
    await expect(BlogArticlePage({ params })).rejects.toThrow('NEXT_NOT_FOUND')
    const meta = (await generateMetadata({ params })) as { variables?: { title?: string } }
    expect(meta.variables?.title).toBe('plan')
  })

  it('renders a member-only post for a member', async () => {
    queryDocs.mockResolvedValue({ success: true, data: [articleRow('member')] })
    authMock.mockResolvedValue({ user: { id: 'reader', role: 'member' } })
    await expect(BlogArticlePage({ params })).resolves.toBeTruthy()
  })

  it('renders a blog-only post for a guest', async () => {
    queryDocs.mockResolvedValue({ success: true, data: [articleRow('blog-only')] })
    authMock.mockResolvedValue(null)
    await expect(BlogArticlePage({ params })).resolves.toBeTruthy()
  })
})
