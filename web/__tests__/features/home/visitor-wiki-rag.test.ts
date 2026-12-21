import { isVisitorSafeWikiPage } from '@/features/home/lib/visitor-wiki-acl'
import { VISITOR_KNOWLEDGE_CORPUS } from '@/features/home/lib/visitor-knowledge-corpus'

describe('isVisitorSafeWikiPage', () => {
  it('allows published visitor pages', () => {
    expect(
      isVisitorSafeWikiPage({
        kind: 'concept',
        slug: 'visitor-ring-overview',
        frontmatter: { status: 'published', tags: ['visitor', 'public'] },
      }),
    ).toBe(true)
  })

  it('rejects schema, drafts, and internal tags', () => {
    expect(
      isVisitorSafeWikiPage({
        kind: 'schema',
        slug: '_schema',
        frontmatter: { status: 'published', tags: ['schema'] },
      }),
    ).toBe(false)
    expect(
      isVisitorSafeWikiPage({
        kind: 'page',
        slug: 'secret-ops',
        frontmatter: { status: 'draft', tags: ['visitor'] },
      }),
    ).toBe(false)
    expect(
      isVisitorSafeWikiPage({
        kind: 'page',
        slug: 'ops',
        frontmatter: { status: 'published', tags: ['internal'] },
      }),
    ).toBe(false)
  })

  it('ships a non-empty public visitor corpus', () => {
    expect(VISITOR_KNOWLEDGE_CORPUS.length).toBeGreaterThanOrEqual(3)
    expect(VISITOR_KNOWLEDGE_CORPUS.every((doc) => doc.tags.includes('visitor'))).toBe(true)
  })
})
