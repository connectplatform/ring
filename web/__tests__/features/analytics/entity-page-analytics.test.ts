/**
 * @jest-environment node
 */
jest.mock('server-only', () => ({}), { virtual: true })

const poolQuery = jest.fn()
const storageDisabled = jest.fn(() => false)

jest.mock('@/auth', () => ({ auth: jest.fn(async () => null) }))
jest.mock('@/lib/database', () => ({ db: jest.fn() }))
jest.mock('@/lib/database/shared-pg-pool', () => ({
  getSharedPgPool: async () => ({ query: poolQuery }),
}))
jest.mock('@/features/analytics/lib/analytics-db', () => ({
  isAnalyticsStorageDisabled: () => storageDisabled(),
  insertAnalyticsEventBatch: jest.fn(),
}))
jest.mock('@/features/analytics/lib/request-forensics', () => ({
  getRequestForensicsContext: jest.fn(),
}))

import {
  ENTITY_VISIT_STATS_SQL,
  getEntityVisitStats,
} from '@/features/analytics/lib/entity-page-analytics'

describe('entity visit stats', () => {
  beforeEach(() => {
    poolQuery.mockReset()
    storageDisabled.mockReturnValue(false)
  })

  it('counts one entity in SQL before any row limit', async () => {
    poolQuery.mockResolvedValue({
      rows: [{ visits_30d: 12, visits_7d: '3', inquiries_30d: 1 }],
    })

    await expect(getEntityVisitStats('entity_1')).resolves.toEqual({
      visits30d: 12,
      visits7d: 3,
      inquiries30d: 1,
    })

    expect(poolQuery).toHaveBeenCalledTimes(1)
    const [sql, params] = poolQuery.mock.calls[0] as [string, unknown[]]
    expect(sql).toBe(ENTITY_VISIT_STATS_SQL)
    expect(sql).toContain(`data->'payload'->>'entityId'`)
    expect(sql).not.toContain('LIMIT')
    expect(params[0]).toBe('entity_1')
    expect(params[1]).toBeInstanceOf(Date)
    expect(params[2]).toBeInstanceOf(Date)
    expect((params[2] as Date).getTime()).toBeGreaterThan((params[1] as Date).getTime())
  })

  it('returns zeros when analytics storage is disabled', async () => {
    storageDisabled.mockReturnValue(true)
    await expect(getEntityVisitStats('entity_1')).resolves.toEqual({
      visits30d: 0,
      visits7d: 0,
      inquiries30d: 0,
    })
    expect(poolQuery).not.toHaveBeenCalled()
  })
})
