import {
  isRecordInScope,
  narrowChannelId,
  ownerScope,
  PLATFORM_SCOPE,
  scopeDbFilters,
  scopeFilter,
} from '@/features/email-crm/lib/crm-scope'
import {
  contactIdFor,
  messageDocIdFor,
  namespaceThreadId,
} from '@/features/email-crm/lib/owner-ids'

const A = 'user-a'
const B = 'user-b'

describe('crm scope', () => {
  const rowA = { ownerUserId: A, channelId: 'ch-a1' }
  const rowB = { ownerUserId: B, channelId: 'ch-b1' }
  const platformRow = { ownerUserId: null, channelId: 'primary' }

  it('member A never sees member B or platform rows', () => {
    const scope = ownerScope(A)
    expect(isRecordInScope(rowA, scope)).toBe(true)
    expect(isRecordInScope(rowB, scope)).toBe(false)
    expect(isRecordInScope(platformRow, scope)).toBe(false)
    expect(isRecordInScope({}, scope)).toBe(false)
    expect(isRecordInScope(null, scope)).toBe(false)
  })

  it('platform scope sees everything', () => {
    for (const r of [rowA, rowB, platformRow]) expect(isRecordInScope(r, PLATFORM_SCOPE)).toBe(true)
  })

  it('channel-limited keys only see their channels', () => {
    const scope = ownerScope(A, ['ch-a2'])
    expect(isRecordInScope(rowA, scope)).toBe(false)
    expect(isRecordInScope({ ownerUserId: A, channelId: 'ch-a2' }, scope)).toBe(true)
    expect(narrowChannelId(scope, 'ch-a1')).toBeNull()
    expect(narrowChannelId(scope, 'ch-a2')).toBe('ch-a2')
    expect(narrowChannelId(scope, undefined)).toBeUndefined()
    expect(narrowChannelId(PLATFORM_SCOPE, 'anything')).toBe('anything')
  })

  it('builds DB-side filters (no fetch-then-filter)', () => {
    expect(scopeFilter(PLATFORM_SCOPE)).toEqual({})
    expect(scopeDbFilters(scopeFilter(ownerScope(A)))).toEqual([{ field: 'ownerUserId', operator: '=', value: A }])
    expect(scopeDbFilters({ ...scopeFilter(ownerScope(A, ['c1', 'c2'])) })).toEqual([
      { field: 'ownerUserId', operator: '=', value: A },
      { field: 'channelId', operator: 'in', value: ['c1', 'c2'] },
    ])
    expect(scopeDbFilters({ ownerUserId: A, channelIds: ['c1', 'c2'], channelId: 'c1' })).toEqual([
      { field: 'ownerUserId', operator: '=', value: A },
      { field: 'channelId', operator: '=', value: 'c1' },
    ])
  })
})

describe('per-owner id namespacing', () => {
  it('keeps platform ids unchanged', () => {
    expect(namespaceThreadId('<m1@x>', { channelId: 'primary', ownerUserId: null })).toBe('<m1@x>')
    expect(messageDocIdFor('<m1@x>', { channelId: 'primary' })).toBe('<m1@x>')
    expect(contactIdFor('Bob@Example.com')).toBe(contactIdFor('bob@example.com'))
  })

  it('gives each member channel its own thread, message and contact ids', () => {
    const a = namespaceThreadId('<m1@x>', { channelId: 'ch-a', ownerUserId: A })
    const b = namespaceThreadId('<m1@x>', { channelId: 'ch-b', ownerUserId: B })
    expect(a).not.toBe(b)
    expect(a).not.toBe('<m1@x>')
    expect(messageDocIdFor('<m1@x>', { channelId: 'ch-a', ownerUserId: A })).not.toBe(
      messageDocIdFor('<m1@x>', { channelId: 'ch-b', ownerUserId: B }),
    )
    expect(contactIdFor('bob@example.com', A)).not.toBe(contactIdFor('bob@example.com', B))
    expect(contactIdFor('bob@example.com', A)).not.toBe(contactIdFor('bob@example.com'))
  })

  it('is idempotent and resists forged cross-owner thread markers', () => {
    const a = namespaceThreadId('<m1@x>', { channelId: 'ch-a', ownerUserId: A })
    expect(namespaceThreadId(a, { channelId: 'ch-a', ownerUserId: A })).toBe(a)
    // A marker from member A's channel arriving on member B's channel stays in B's namespace.
    const forged = namespaceThreadId(a, { channelId: 'ch-b', ownerUserId: B })
    expect(forged.startsWith('own:ch-b:')).toBe(true)
    // A member marker arriving on a platform channel cannot land in a member namespace.
    expect(namespaceThreadId(a, { channelId: 'primary', ownerUserId: null }).startsWith('own:')).toBe(false)
  })
})
