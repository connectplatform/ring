import { describe, expect, it } from '@jest/globals'
import { parseOpportunityListQuery } from '@/features/opportunities/lib/opportunity-search-params'
import { buildMyOpportunityRailFilters } from '@/features/opportunities/lib/opportunity-list-query'
import {
  parseMyOpportunitiesView,
  isMyOpportunitiesInteractionView,
} from '@/features/opportunities/lib/lifecycle-status'

describe('opportunity search params', () => {
  it('parses search GET without q', () => {
    const parsed = parseOpportunityListQuery(new URLSearchParams('types=offer&limit=20'))
    expect(parsed.query).toBeUndefined()
    expect(parsed.types).toEqual(['offer'])
    expect(parsed.limit).toBe(20)
  })

  it('builds owner rail filters without a visibility gate', () => {
    expect(buildMyOpportunityRailFilters({ query: 'solar', types: ['offer'], categories: ['energy'] })).toEqual([
      { field: 'title', operator: 'ilike', value: '%solar%' },
      { field: 'type', operator: 'in', value: ['offer'] },
      { field: 'category', operator: 'in', value: ['energy'] },
    ])
  })
})

describe('my opportunities views', () => {
  it('keeps saved and applied instead of mapping saved to all', () => {
    expect(parseMyOpportunitiesView('saved')).toBe('saved')
    expect(parseMyOpportunitiesView('applied')).toBe('applied')
    expect(isMyOpportunitiesInteractionView('saved')).toBe(true)
    expect(isMyOpportunitiesInteractionView('all')).toBe(false)
  })
})
