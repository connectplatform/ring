/**
 * @jest-environment node
 *
 * Petition signing: gates (type, visibility, status) and an atomic, race-safe write.
 * The Postgres block runs only when SIGN_PETITION_PG_URL points at a throwaway DB.
 */
jest.mock('server-only', () => ({}), { virtual: true })

const authMock = jest.fn()
const findById = jest.fn()
const poolQuery = jest.fn()

jest.mock('next/server', () => ({
  connection: jest.fn(async () => undefined),
  NextResponse: {
    json: (body: unknown, init?: { status?: number }) => ({
      status: init?.status ?? 200,
      json: async () => body,
    }),
  },
}))
jest.mock('@/auth', () => ({ auth: () => authMock() }))
jest.mock('@/lib/database', () => ({
  initializeDatabase: jest.fn(async () => ({ success: true })),
  getDatabaseService: () => ({ findById }),
}))
jest.mock('@/lib/database/shared-pg-pool', () => ({ getSharedPgPool: async () => ({ query: poolQuery }) }))
jest.mock('@/features/entities/lib/entity-roles', () => ({
  loadViewerEntityAccessIds: jest.fn(async () => new Set<string>()),
}))
jest.mock('@/lib/logger', () => ({ logger: { error: jest.fn(), info: jest.fn(), warn: jest.fn() } }))

import { Pool } from 'pg'
import { POST } from '@/app/api/opportunities/[id]/sign/route'
import {
  SIGN_PETITION_SQL,
  appendPetitionSignature,
  isPetitionOpportunity,
} from '@/features/opportunities/services/sign-petition'

function petition(extra: Record<string, unknown> = {}, meta: Record<string, unknown> = {}) {
  return {
    id: 'p1',
    type: 'civic_petition',
    status: 'active',
    visibility: 'public',
    isConfidential: false,
    createdBy: 'author',
    metadata: { signedUserIds: ['author'], signatureCount: 1, signatureTarget: 100, ...meta },
    ...extra,
  }
}

async function call(id = 'p1') {
  const res = await POST({} as never, { params: Promise.resolve({ id }) })
  return { status: res.status, body: await res.json() }
}

describe('POST /api/opportunities/[id]/sign', () => {
  beforeEach(() => {
    authMock.mockReset().mockResolvedValue({ user: { id: 'u1', role: 'subscriber' } })
    findById.mockReset()
    poolQuery.mockReset()
  })

  it('401 without a session', async () => {
    authMock.mockResolvedValue(null)
    expect((await call()).status).toBe(401)
  })

  it('400 for an opportunity that is not a petition (no write)', async () => {
    findById.mockResolvedValue({ success: true, data: petition({ type: 'offer' }) })
    expect((await call()).status).toBe(400)
    expect(poolQuery).not.toHaveBeenCalled()
  })

  it('accepts metadata.civicKind petitions', () => {
    expect(isPetitionOpportunity(petition({ type: 'collective_need' }, { civicKind: 'civic_petition' }))).toBe(true)
  })

  it.each([
    ['member-only', { visibility: 'member' }],
    ['confidential', { isConfidential: true }],
    ['draft', { status: 'draft' }],
    ['archived', { status: 'archived' }],
    ['entity-scoped', { visibility: 'entity', organizationId: 'org-x' }],
  ])('404 for a %s petition the viewer cannot see (no write)', async (_label, extra) => {
    findById.mockResolvedValue({ success: true, data: petition(extra) })
    expect((await call()).status).toBe(404)
    expect(poolQuery).not.toHaveBeenCalled()
  })

  it('409 for a visible but closed petition', async () => {
    findById.mockResolvedValue({ success: true, data: petition({ status: 'closed' }) })
    expect((await call()).status).toBe(409)
    expect(poolQuery).not.toHaveBeenCalled()
  })

  it('signs through the single atomic UPDATE', async () => {
    findById.mockResolvedValue({ success: true, data: petition() })
    poolQuery.mockResolvedValue({
      rows: [{ metadata: { signedUserIds: ['author', 'u1'], signatureCount: 2, signatureTarget: 100 } }],
    })
    const { status, body } = await call()
    expect(status).toBe(200)
    expect(body).toEqual({ success: true, alreadySigned: false, signatureCount: 2, signatureTarget: 100 })
    expect(poolQuery).toHaveBeenCalledTimes(1)
    expect(poolQuery.mock.calls[0][0]).toBe(SIGN_PETITION_SQL)
    expect(poolQuery.mock.calls[0][1].slice(0, 2)).toEqual(['p1', 'u1'])
  })

  it('reports alreadySigned when a parallel request from the same user won the race', async () => {
    findById
      .mockResolvedValueOnce({ success: true, data: petition() })
      .mockResolvedValueOnce({ success: true, data: petition({}, { signedUserIds: ['author', 'u1'], signatureCount: 2 }) })
    poolQuery.mockResolvedValue({ rows: [] })
    const { status, body } = await call()
    expect(status).toBe(200)
    expect(body.alreadySigned).toBe(true)
    expect(body.signatureCount).toBe(2)
  })

  it('does not re-write when the user already signed', async () => {
    findById.mockResolvedValue({ success: true, data: petition({}, { signedUserIds: ['author', 'u1'], signatureCount: 2 }) })
    const { body } = await call()
    expect(body.alreadySigned).toBe(true)
    expect(poolQuery).not.toHaveBeenCalled()
  })
})

const PG_URL = process.env.SIGN_PETITION_PG_URL
const pgDescribe = PG_URL ? describe : describe.skip

pgDescribe('appendPetitionSignature on real Postgres (throwaway DB only)', () => {
  let pool: Pool
  beforeAll(async () => {
    pool = new Pool({ connectionString: PG_URL, max: 40 })
    await pool.query(`CREATE TABLE IF NOT EXISTS opportunities (
      id VARCHAR(255) PRIMARY KEY, data JSONB NOT NULL DEFAULT '{}',
      created_at TIMESTAMPTZ DEFAULT NOW(), updated_at TIMESTAMPTZ DEFAULT NOW())`)
  })
  afterAll(async () => {
    await pool.query(`DROP TABLE IF EXISTS opportunities`)
    await pool.end()
  })

  async function seed(id: string, data: Record<string, unknown>) {
    await pool.query(`INSERT INTO opportunities (id, data) VALUES ($1, $2::jsonb)
      ON CONFLICT (id) DO UPDATE SET data = EXCLUDED.data`, [id, JSON.stringify(data)])
  }

  it('keeps every signature when 30 people sign at the same time', async () => {
    await seed('race', petition())
    const users = Array.from({ length: 30 }, (_, i) => `signer-${i}`)
    const results = await Promise.all(users.map((u) => appendPetitionSignature(pool, 'race', u)))
    expect(results.every((r) => r !== null)).toBe(true)
    const { rows } = await pool.query(`SELECT data->'metadata' AS m FROM opportunities WHERE id = 'race'`)
    const meta = rows[0].m
    expect(new Set(meta.signedUserIds).size).toBe(31)
    expect(meta.signedUserIds).toHaveLength(31)
    expect(meta.signatureCount).toBe(31)
    expect(meta.signatureTarget).toBe(100)
  })

  it('records one signature when the same user double-submits concurrently', async () => {
    await seed('dup', petition())
    const results = await Promise.all(Array.from({ length: 10 }, () => appendPetitionSignature(pool, 'dup', 'same')))
    expect(results.filter((r) => r !== null)).toHaveLength(1)
    const { rows } = await pool.query(`SELECT data->'metadata' AS m FROM opportunities WHERE id = 'dup'`)
    expect(rows[0].m.signedUserIds).toEqual(['author', 'same'])
    expect(rows[0].m.signatureCount).toBe(2)
  })

  it('refuses non-petitions and non-active rows, and fills defaults on bare metadata', async () => {
    await seed('offer', petition({ type: 'offer' }))
    await seed('closed', petition({ status: 'closed' }))
    await seed('bare', { type: 'civic_petition', status: 'active' })
    expect(await appendPetitionSignature(pool, 'offer', 'x')).toBeNull()
    expect(await appendPetitionSignature(pool, 'closed', 'x')).toBeNull()
    const meta = await appendPetitionSignature(pool, 'bare', 'x')
    expect(meta).toEqual({ signedUserIds: ['x'], signatureCount: 2, signatureTarget: 250 })
  })
})
