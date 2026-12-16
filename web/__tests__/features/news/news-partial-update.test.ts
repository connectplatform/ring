/**
 * @jest-environment node
 *
 * updateNewsArticle is a PATCH-style partial update: omitted fields keep their stored value,
 * explicit values (including false / [] / 'draft') overwrite, empty required text is rejected.
 * Also covers the MCP PATCH and /publish routes that delegate to it.
 */
jest.mock('server-only', () => ({}))
jest.mock('next/server', () => ({
  NextResponse: {
    json: (body: unknown, init?: { status?: number }) => ({ status: init?.status ?? 200, body }),
  },
}))
jest.mock('react', () => ({ ...jest.requireActual('react'), cache: (fn: unknown) => fn }))
jest.mock('@/lib/logger', () => ({ logger: { info: jest.fn(), error: jest.fn(), warn: jest.fn() } }))

const auth = jest.fn()
jest.mock('@/auth', () => ({ auth: () => auth() }))

const readDoc = jest.fn()
const updateDoc = jest.fn()
const queryDocs = jest.fn()
jest.mock('@/lib/database', () => ({
  db: () => ({
    readDoc: (...a: unknown[]) => readDoc(...a),
    updateDoc: (...a: unknown[]) => updateDoc(...a),
    queryDocs: (...a: unknown[]) => queryDocs(...a),
    findDocById: (...a: unknown[]) => readDoc(...a),
  }),
}))
jest.mock('@/lib/news/map-news-document', () => ({ mapNewsDocument: (d: unknown) => d }))
jest.mock('@/features/news/lib/news-mutation-sync', () => ({ syncNewsDiscovery: jest.fn(async () => undefined) }))
jest.mock('@/app/api/mcp/v1/_lib/guard', () => ({
  withMcpGuard:
    (handler: (...a: unknown[]) => unknown) =>
    (request: unknown, context: unknown) =>
      handler(request, { id: 'admin-1', role: 'admin' }, context),
}))

import { updateNewsArticle } from '@/features/news/services/news-service'
import { PATCH } from '@/app/api/mcp/v1/news/[id]/route'
import { POST as PUBLISH } from '@/app/api/mcp/v1/news/[id]/publish/route'

const EXISTING = {
  id: 'n1',
  authorId: 'author-1',
  title: 'Stored title',
  slug: 'stored-title',
  content: 'Stored content',
  excerpt: 'Stored excerpt',
  category: 'tech',
  tags: ['a', 'b'],
  status: 'draft',
  visibility: 'member',
  featured: true,
  featuredImage: '/img.png',
  gallery: [{ url: '/g.png' }],
  seo: { metaTitle: 'seo' },
  publishedAt: null,
}

type Res = { status: number; body: { success: boolean; data?: unknown; error?: string } }
const ctx = { params: Promise.resolve({ id: 'n1' }) }
const jsonReq = (body: unknown) => ({ json: async () => body }) as never

/** Last payload written through db().updateDoc */
const written = () => updateDoc.mock.calls[updateDoc.mock.calls.length - 1][2] as Record<string, unknown>

beforeEach(() => {
  jest.clearAllMocks()
  auth.mockResolvedValue({ user: { id: 'admin-1', role: 'admin' } })
  readDoc.mockResolvedValue({ success: true, data: { ...EXISTING } })
  queryDocs.mockResolvedValue({ success: true, data: [] })
  updateDoc.mockImplementation(async (_c: string, _id: string, patch: Record<string, unknown>) => ({
    success: true,
    data: { ...EXISTING, ...patch },
  }))
})

describe('updateNewsArticle partial updates', () => {
  it('empty patch preserves title/content/excerpt/status/visibility/featured/category/tags', async () => {
    const result = await updateNewsArticle('n1', {})
    expect(result.success).toBe(true)
    const patch = written()
    for (const key of [
      'title', 'content', 'excerpt', 'status', 'visibility', 'featured', 'category', 'tags',
      'featuredImage', 'featuredImageAsset', 'gallery', 'seo',
    ]) {
      expect(patch).not.toHaveProperty(key)
    }
    expect(patch.slug).toBe('stored-title')
    expect(result.data).toMatchObject({
      title: 'Stored title', content: 'Stored content', excerpt: 'Stored excerpt', status: 'draft',
      visibility: 'member', featured: true, category: 'tech', tags: ['a', 'b'],
    })
    expect(queryDocs).not.toHaveBeenCalled()
  })

  it('changing only the excerpt does not touch other fields nor the slug', async () => {
    const result = await updateNewsArticle('n1', { excerpt: 'New excerpt' })
    expect(result.success).toBe(true)
    expect(written()).toMatchObject({ excerpt: 'New excerpt', slug: 'stored-title' })
    expect(written()).not.toHaveProperty('title')
    expect(written()).not.toHaveProperty('tags')
  })

  it('title-only patch keeps the stored slug (public URL is stable)', async () => {
    await updateNewsArticle('n1', { title: 'A brand new title' })
    expect(written().title).toBe('A brand new title')
    expect(written().slug).toBe('stored-title')
  })

  it('explicit values overwrite, including falsy ones (featured:false, tags:[], status:draft)', async () => {
    readDoc.mockResolvedValue({ success: true, data: { ...EXISTING, status: 'published', publishedAt: new Date('2026-01-01') } })
    const result = await updateNewsArticle('n1', {
      featured: false,
      tags: [],
      status: 'draft',
      visibility: 'public',
      category: 'other',
      title: 'T2',
      content: 'C2',
      excerpt: 'E2',
    })
    expect(result.success).toBe(true)
    expect(written()).toMatchObject({
      featured: false, tags: [], status: 'draft', visibility: 'public', category: 'other',
      title: 'T2', content: 'C2', excerpt: 'E2',
    })
  })

  it('null clears nullable media/SEO fields; omitted keeps them', async () => {
    await updateNewsArticle('n1', { featuredImageAsset: null, seo: null, featuredImage: '' })
    expect(written()).toMatchObject({ featuredImageAsset: null, seo: null, featuredImage: null })
    expect(written()).not.toHaveProperty('gallery')
  })

  it('rejects explicitly empty title/content/excerpt', async () => {
    for (const patch of [{ title: '  ' }, { content: '' }, { excerpt: '' }]) {
      const result = await updateNewsArticle('n1', patch)
      expect(result.success).toBe(false)
      expect(result.error).toMatch(/cannot be empty/)
    }
    expect(updateDoc).not.toHaveBeenCalled()
  })

  it('still enforces slug collision and role visibility checks when those fields are sent', async () => {
    queryDocs.mockResolvedValue({ success: true, data: [{ id: 'other' }] })
    const clash = await updateNewsArticle('n1', { slug: 'taken' })
    expect(clash).toMatchObject({ success: false, error: 'Article with this slug already exists' })

    auth.mockResolvedValue({ user: { id: 'author-1', role: 'member' } })
    const denied = await updateNewsArticle('n1', { visibility: 'confidential' })
    expect(denied.success).toBe(false)
    expect(updateDoc).not.toHaveBeenCalled()
  })

  it('sets publishedAt on first publish only', async () => {
    await updateNewsArticle('n1', { status: 'published' })
    expect(written().publishedAt).toBeInstanceOf(Date)

    const earlier = new Date('2026-02-02')
    readDoc.mockResolvedValue({ success: true, data: { ...EXISTING, status: 'published', publishedAt: earlier } })
    await updateNewsArticle('n1', { status: 'published' })
    expect(written().publishedAt).toBe(earlier)
  })
})

describe('PATCH /api/mcp/v1/news/[id]', () => {
  it('a body with only one field preserves everything else', async () => {
    const res = (await PATCH(jsonReq({ excerpt: 'only excerpt' }), ctx as never)) as unknown as Res
    expect(res.status).toBe(200)
    const patch = written()
    expect(patch.excerpt).toBe('only excerpt')
    for (const key of ['title', 'content', 'status', 'visibility', 'featured', 'category', 'tags']) {
      expect(patch).not.toHaveProperty(key)
    }
  })

  it('an empty body is a valid no-op (no more "title, content, excerpt required")', async () => {
    const res = (await PATCH(jsonReq({}), ctx as never)) as unknown as Res
    expect(res.status).toBe(200)
    expect(res.body.success).toBe(true)
  })

  it('explicit featured:false / tags:[] / status:draft overwrite', async () => {
    await PATCH(jsonReq({ featured: false, tags: [], status: 'draft' }), ctx as never)
    expect(written()).toMatchObject({ featured: false, tags: [], status: 'draft' })
  })
})

describe('POST /api/mcp/v1/news/[id]/publish', () => {
  it('sets status published and preserves visibility/featured/category/tags/title/content/excerpt', async () => {
    const res = (await PUBLISH(jsonReq({}), ctx as never)) as unknown as Res
    expect(res.status).toBe(200)
    const patch = written()
    expect(patch.status).toBe('published')
    expect(patch.publishedAt).toBeInstanceOf(Date)
    for (const key of ['title', 'content', 'excerpt', 'visibility', 'featured', 'category', 'tags']) {
      expect(patch).not.toHaveProperty(key)
    }
    expect(res.body.data).toMatchObject({
      title: 'Stored title', content: 'Stored content', excerpt: 'Stored excerpt',
      visibility: 'member', featured: true, category: 'tech', tags: ['a', 'b'], status: 'published',
    })
  })

  it('publish still honours explicit overrides in the body but forces status published', async () => {
    await PUBLISH(jsonReq({ featured: false, tags: [], status: 'draft' }), ctx as never)
    expect(written()).toMatchObject({ featured: false, tags: [], status: 'published' })
  })
})
