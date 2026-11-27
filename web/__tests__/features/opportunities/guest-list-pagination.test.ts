/**
 * @jest-environment node
 */
import { UserRolesArray } from '@/features/auth/user-role'

const queryDocs = jest.fn()
jest.mock('@/lib/database', () => ({ db: () => ({ queryDocs, findDocById: jest.fn() }) }))
jest.mock('@/auth', () => ({ auth: jest.fn(async () => null) }))
jest.mock('@/features/opportunities/services/get-viewer-interactions', () => ({
  getViewerHiddenOpportunityIds: jest.fn(async () => []),
}))
jest.mock('@/features/opportunities/services/attach-opportunity-feed-fields', () => ({
  attachOpportunityFeedFields: jest.fn(async (rows: unknown[]) => rows),
}))

import { getOpportunitiesForRole } from '@/features/opportunities/services/get-opportunities'

function row(i: number, extra: Record<string, unknown> = {}) {
  return {
    id: `opp-${i}`,
    title: `Opportunity ${i}`,
    type: 'offer',
    status: 'active',
    visibility: 'public',
    isConfidential: false,
    createdBy: 'u',
    organizationId: 'org',
    dateCreated: new Date(2026, 0, 30 - i).toISOString(),
    ...extra,
  }
}

describe('guest opportunity list pagination', () => {
  beforeEach(() => queryDocs.mockReset())

  it('pushes visibility, confidentiality and status into the DB query', async () => {
    queryDocs.mockResolvedValue({ success: true, data: [] })
    await getOpportunitiesForRole({ userRole: UserRolesArray.visitor, limit: 5 })
    const { filters, pagination } = queryDocs.mock.calls[0][0]
    expect(pagination).toEqual({ limit: 5 })
    expect(filters).toEqual(
      expect.arrayContaining([
        { field: 'visibility', operator: 'in', value: ['public'] },
        { field: 'isConfidential', operator: '==', value: false },
        { field: 'status', operator: 'not-in', value: ['draft', 'archived'] },
      ]),
    )
  })

  it('returns the full DB page and a next cursor (no post-fetch shrinking)', async () => {
    // Filtering after LIMIT shrank pages and cleared hasMore; the service now
    // trusts the SQL filters and returns the page as fetched.
    queryDocs.mockResolvedValue({
      success: true,
      data: [row(1), row(2), row(3, { visibility: undefined }), row(4), row(5)],
    })
    const result = await getOpportunitiesForRole({ userRole: UserRolesArray.visitor, limit: 5 })
    expect(result.opportunities).toHaveLength(5)
    expect(result.lastVisible).toBe('opp-5')
  })
})
