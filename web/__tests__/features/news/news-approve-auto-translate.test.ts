/**
 * @jest-environment node
 *
 * approveMainPagePublication: AI translation fan-out is opt-in.
 * Precedence: explicit option > env NEWS_AUTO_TRANSLATE > ring-config features.news.autoTranslate > false.
 */
jest.mock('server-only', () => ({}))
jest.mock('@/lib/logger', () => ({ logger: { info: jest.fn(), error: jest.fn(), warn: jest.fn() } }))

const findDocById = jest.fn()
const updateDoc = jest.fn()
jest.mock('@/lib/database', () => ({
  db: () => ({
    findDocById: (...a: unknown[]) => findDocById(...a),
    updateDoc: (...a: unknown[]) => updateDoc(...a),
    createDoc: jest.fn(async () => ({ success: true })),
  }),
}))
jest.mock('@/features/news/services/news-scoring-service', () => ({ scoreNewsForMainPage: jest.fn() }))
jest.mock('@/lib/news/translit-slug', () => ({ translitSlug: (s: string) => s }))
jest.mock('@/lib/wallet/reward-credit-service', () => ({ enqueueRewardCreditAddEvent: jest.fn(async () => undefined) }))

const generateArticleTranslations = jest.fn(async () => ({ created: [], skipped: [] }))
jest.mock('@/features/news/services/article-translation', () => ({
  generateArticleTranslations: (...a: unknown[]) => (generateArticleTranslations as (...b: unknown[]) => unknown)(...a),
}))

let configFlag: boolean | undefined
jest.mock('@/lib/ring-config-core', () => ({
  getSystemConfigSnapshot: () => ({ features: { news: { autoTranslate: configFlag } } }),
}))

import { approveMainPagePublication } from '@/features/news/services/news-promotion-workflow'
import { isNewsAutoTranslateEnabled } from '@/features/news/lib/news-auto-translate'

const flush = async () => {
  for (let i = 0; i < 10; i++) await new Promise((r) => setImmediate(r))
}

const ORIGINAL_ENV = process.env.NEWS_AUTO_TRANSLATE

beforeEach(() => {
  jest.clearAllMocks()
  delete process.env.NEWS_AUTO_TRANSLATE
  configFlag = undefined
  findDocById.mockResolvedValue({ success: true, data: { id: 'n1', authorId: 'u1', featured: false } })
  updateDoc.mockResolvedValue({ success: true })
})

afterAll(() => {
  if (ORIGINAL_ENV === undefined) delete process.env.NEWS_AUTO_TRANSLATE
  else process.env.NEWS_AUTO_TRANSLATE = ORIGINAL_ENV
})

describe('approveMainPagePublication auto-translation', () => {
  it('skips generateArticleTranslations by default (opt-in) but still approves', async () => {
    await approveMainPagePublication('n1', 'actor-1')
    await flush()
    expect(updateDoc).toHaveBeenCalledWith('news', 'n1', expect.objectContaining({ mainPageStatus: 'published_main', status: 'published' }))
    expect(generateArticleTranslations).not.toHaveBeenCalled()
  })

  it('runs generateArticleTranslations when autoTranslate: true is passed', async () => {
    await approveMainPagePublication('n1', 'actor-1', { autoTranslate: true })
    await flush()
    expect(generateArticleTranslations).toHaveBeenCalledTimes(1)
    expect(generateArticleTranslations).toHaveBeenCalledWith('n1', 'actor-1')
  })

  it('explicit autoTranslate: false beats env and config', async () => {
    process.env.NEWS_AUTO_TRANSLATE = 'true'
    configFlag = true
    await approveMainPagePublication('n1', 'actor-1', { autoTranslate: false })
    await flush()
    expect(generateArticleTranslations).not.toHaveBeenCalled()
  })

  it('env NEWS_AUTO_TRANSLATE=true enables it when no explicit option is given', async () => {
    process.env.NEWS_AUTO_TRANSLATE = 'true'
    await approveMainPagePublication('n1', 'actor-1')
    await flush()
    expect(generateArticleTranslations).toHaveBeenCalledTimes(1)
  })

  it('ring-config features.news.autoTranslate=true enables it; env=false overrides config', async () => {
    configFlag = true
    await approveMainPagePublication('n1', 'actor-1')
    await flush()
    expect(generateArticleTranslations).toHaveBeenCalledTimes(1)

    generateArticleTranslations.mockClear()
    process.env.NEWS_AUTO_TRANSLATE = 'false'
    await approveMainPagePublication('n1', 'actor-1')
    await flush()
    expect(generateArticleTranslations).not.toHaveBeenCalled()
  })
})

describe('isNewsAutoTranslateEnabled', () => {
  it('defaults to false and parses env variants', () => {
    expect(isNewsAutoTranslateEnabled()).toBe(false)
    for (const v of ['true', '1', 'YES', 'on']) {
      process.env.NEWS_AUTO_TRANSLATE = v
      expect(isNewsAutoTranslateEnabled()).toBe(true)
    }
    for (const v of ['false', '0', 'no', 'off']) {
      process.env.NEWS_AUTO_TRANSLATE = v
      expect(isNewsAutoTranslateEnabled()).toBe(false)
    }
    process.env.NEWS_AUTO_TRANSLATE = 'garbage'
    configFlag = true
    expect(isNewsAutoTranslateEnabled()).toBe(true)
  })
})
