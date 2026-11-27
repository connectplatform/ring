/**
 * @jest-environment node
 *
 * Member A must not read member B's CRM data via the admin API or ring-mcp.
 */
jest.mock('server-only', () => ({}))
jest.mock('next/server', () => ({
  NextResponse: {
    json: (body: unknown, init?: { status?: number }) => ({ status: init?.status ?? 200, body }),
  },
  connection: async () => {},
}))

const requireCrmScope = jest.fn()
jest.mock('@/features/email-crm/lib/admin-auth', () => ({
  requireCrmScope: () => requireCrmScope(),
}))

const threads: Record<string, Record<string, unknown>> = {
  't-a': { id: 't-a', ownerUserId: 'user-a', channelId: 'ch-a', subject: 'A secret' },
  't-b': { id: 't-b', ownerUserId: 'user-b', channelId: 'ch-b', subject: 'B secret' },
  't-p': { id: 't-p', ownerUserId: null, channelId: 'primary', subject: 'Platform' },
}
const listThreads = jest.fn(async () => [])
jest.mock('@/features/email-crm/services/email-thread-service', () => ({
  EmailThreadService: {
    getThread: async (id: string) => threads[id] ?? null,
    listThreads: (...a: unknown[]) => listThreads(...(a as [])),
  },
}))
jest.mock('@/features/email-crm/services/email-message-service', () => ({
  EmailMessageService: { listByThread: async () => [] },
}))
jest.mock('@/features/email-crm/pipeline/drafts/draft-service', () => ({
  getEmailDraftService: () => ({ getThreadDrafts: async () => [], getPendingDrafts: async () => [] }),
}))
jest.mock('@/features/email-crm/pipeline/crm/task-service', () => ({
  getEmailTaskService: () => ({ getThreadTasks: async () => [] }),
}))
jest.mock('@/features/email-crm/services/crm-channel-service', () => ({
  ChannelInputError: class ChannelInputError extends Error {},
}))
jest.mock('@/features/email-crm/lib/unsubscribe-allow-hosts', () => ({
  getConfiguredUnsubscribeAllowHosts: () => [],
}))
jest.mock('@/features/email-crm/pipeline/imap/config', () => ({ loadCrmChannels: () => [] }))

const verifyMcpToken = jest.fn()
jest.mock('@/lib/auth/service-token', () => ({
  verifyMcpToken: (...a: unknown[]) => verifyMcpToken(...a),
}))

import { GET as adminThreadGet } from '@/app/api/admin/email/threads/[id]/route'
import { GET as mcpThreadGet } from '@/app/api/mcp/v1/email/threads/[id]/route'
import { GET as mcpThreadsList } from '@/app/api/mcp/v1/email/threads/route'

type Res = { status: number; body: any }
const ctx = (id: string) => ({ params: Promise.resolve({ id }) })
const req = (url = 'https://ring.test/api') => ({ url, nextUrl: new URL(url), headers: new Headers() }) as any

function memberActor(ownerUserId: string, channelIds?: string[]) {
  return {
    id: ownerUserId,
    email: `${ownerUserId}@x.test`,
    name: ownerUserId,
    role: 'member',
    scope: { kind: 'owner', ownerUserId, channelIds, scopes: ['email:read'], keyId: 'k1' },
  }
}

describe('admin API scope isolation', () => {
  it('member A reads own thread', async () => {
    requireCrmScope.mockResolvedValue({
      session: { user: { id: 'user-a' } },
      scope: { kind: 'owner', ownerUserId: 'user-a' },
      isPlatformAdmin: false,
    })
    const res = (await adminThreadGet(req(), ctx('t-a') as any)) as unknown as Res
    expect(res.status).toBe(200)
    expect(res.body.thread.subject).toBe('A secret')
  })

  it('member A gets 404 for member B and platform threads', async () => {
    requireCrmScope.mockResolvedValue({
      session: { user: { id: 'user-a' } },
      scope: { kind: 'owner', ownerUserId: 'user-a' },
      isPlatformAdmin: false,
    })
    for (const id of ['t-b', 't-p']) {
      const res = (await adminThreadGet(req(), ctx(id) as any)) as unknown as Res
      expect(res.status).toBe(404)
      expect(JSON.stringify(res.body)).not.toContain('secret')
    }
  })

  it('lapsed members are refused before any read', async () => {
    requireCrmScope.mockResolvedValue({ error: 'Active membership required', status: 403, code: 'membership_required' })
    const res = (await adminThreadGet(req(), ctx('t-a') as any)) as unknown as Res
    expect(res.status).toBe(403)
    expect(res.body.code).toBe('membership_required')
  })

  it('platform admin sees all', async () => {
    requireCrmScope.mockResolvedValue({
      session: { user: { id: 'admin' } },
      scope: { kind: 'platform' },
      isPlatformAdmin: true,
    })
    for (const id of ['t-a', 't-b', 't-p']) {
      const res = (await adminThreadGet(req(), ctx(id) as any)) as unknown as Res
      expect(res.status).toBe(200)
    }
  })
})

describe('ring-mcp scope isolation', () => {
  it('member key for A gets 404 on B thread, 200 on own', async () => {
    verifyMcpToken.mockResolvedValue({ ok: true, actor: memberActor('user-a') })
    const own = (await mcpThreadGet(req(), ctx('t-a') as any)) as unknown as Res
    expect(own.status).toBe(200)
    const other = (await mcpThreadGet(req(), ctx('t-b') as any)) as unknown as Res
    expect(other.status).toBe(404)
    const platform = (await mcpThreadGet(req(), ctx('t-p') as any)) as unknown as Res
    expect(platform.status).toBe(404)
  })

  it('channel-limited key cannot read other channels of the same owner', async () => {
    verifyMcpToken.mockResolvedValue({ ok: true, actor: memberActor('user-a', ['ch-other']) })
    const res = (await mcpThreadGet(req(), ctx('t-a') as any)) as unknown as Res
    expect(res.status).toBe(404)
  })

  it('thread list filters by owner in the DB query', async () => {
    verifyMcpToken.mockResolvedValue({ ok: true, actor: memberActor('user-a') })
    listThreads.mockClear()
    const res = (await mcpThreadsList(
      req('https://ring.test/api/mcp/v1/email/threads?minLeadScore=40&sort=leadScore'),
    )) as unknown as Res
    expect(res.status).toBe(200)
    expect(listThreads).toHaveBeenCalledWith(
      expect.objectContaining({ ownerUserId: 'user-a', minLeadScore: 40, orderByLeadScore: true }),
    )
  })

  it('a channel filter outside the key scope returns nothing without querying', async () => {
    verifyMcpToken.mockResolvedValue({ ok: true, actor: memberActor('user-a', ['ch-a']) })
    listThreads.mockClear()
    const res = (await mcpThreadsList(
      req('https://ring.test/api/mcp/v1/email/threads?channelId=ch-b'),
    )) as unknown as Res
    expect(res.status).toBe(200)
    expect(res.body.data.items).toEqual([])
    expect(listThreads).not.toHaveBeenCalled()
  })

  it('env (superadmin) key keeps platform scope', async () => {
    verifyMcpToken.mockResolvedValue({
      ok: true,
      actor: { id: 'svc', email: 's', name: 's', role: 'superadmin' },
    })
    const res = (await mcpThreadGet(req(), ctx('t-b') as any)) as unknown as Res
    expect(res.status).toBe(200)
  })
})
