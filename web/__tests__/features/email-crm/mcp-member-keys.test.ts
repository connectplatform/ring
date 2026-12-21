/**
 * @jest-environment node
 *
 * Member-issued ring-mcp keys: hashed, owner-scoped, denied on non-email routes.
 */
import fs from 'fs'
import path from 'path'

jest.mock('server-only', () => ({}))
jest.mock('next/server', () => ({
  NextResponse: {
    json: (body: unknown, init?: { status?: number }) => ({ status: init?.status ?? 200, body }),
  },
}))

const resolveMemberMcpActor = jest.fn()
jest.mock('@/features/email-crm/services/mcp-key-service', () => ({
  resolveMemberMcpActor: (...a: unknown[]) => resolveMemberMcpActor(...a),
}))

import { scopedActorDenial, withMcpGuard } from '@/app/api/mcp/v1/_lib/guard'
import { verifyMcpToken } from '@/lib/auth/service-token'
import {
  generateMemberMcpToken,
  hashMcpToken,
  isMemberMcpToken,
  normalizeMcpKeyScopes,
} from '@/lib/auth/mcp-key-format'

const memberActor = {
  id: 'user-a',
  email: 'a@x.test',
  name: 'A',
  role: 'member',
  scope: { kind: 'owner' as const, ownerUserId: 'user-a', scopes: ['email:read'], keyId: 'k1' },
}

function req(token?: string) {
  const headers = new Headers()
  if (token) headers.set('authorization', `Bearer ${token}`)
  return { headers, url: 'https://ring.test/api/mcp/v1/x', nextUrl: new URL('https://ring.test/api/mcp/v1/x') } as any
}

describe('member key format', () => {
  it('generates rmk_ tokens and stores only a hash', () => {
    const { token, prefix, keyHash } = generateMemberMcpToken()
    expect(isMemberMcpToken(token)).toBe(true)
    expect(token.startsWith(prefix)).toBe(true)
    expect(keyHash).toBe(hashMcpToken(token))
    expect(keyHash).not.toContain(token)
    expect(keyHash).toMatch(/^[a-f0-9]{64}$/)
    expect(isMemberMcpToken('some-env-key')).toBe(false)
    expect(generateMemberMcpToken().token).not.toBe(token)
  })

  it('normalises scopes with read as the default', () => {
    expect(normalizeMcpKeyScopes(undefined)).toEqual(['email:read'])
    expect(normalizeMcpKeyScopes(['email:read', 'admin:all'])).toEqual(['email:read'])
  })
})

describe('verifyMcpToken', () => {
  const prev = process.env.RING_MCP_ACCESS_KEY
  beforeEach(() => {
    process.env.RING_MCP_ACCESS_KEY = 'env-key-1,env-key-2'
    resolveMemberMcpActor.mockReset()
  })
  afterAll(() => {
    if (prev === undefined) delete process.env.RING_MCP_ACCESS_KEY
    else process.env.RING_MCP_ACCESS_KEY = prev
  })

  it('env keys stay unscoped superadmin', async () => {
    const r = await verifyMcpToken(req('env-key-2'))
    expect(r.ok).toBe(true)
    if (r.ok) {
      expect(r.actor.scope).toBeUndefined()
      expect(String(r.actor.role)).toBe('superadmin')
    }
    expect(resolveMemberMcpActor).not.toHaveBeenCalled()
  })

  it('rejects unknown non-member tokens without a DB lookup', async () => {
    const r = await verifyMcpToken(req('guess'))
    expect(r).toMatchObject({ ok: false, status: 401 })
    expect(resolveMemberMcpActor).not.toHaveBeenCalled()
    expect(await verifyMcpToken(req())).toMatchObject({ ok: false, status: 401 })
  })

  it('resolves rmk_ tokens through the member key store', async () => {
    const { token } = generateMemberMcpToken()
    resolveMemberMcpActor.mockResolvedValueOnce({ ok: true, actor: memberActor })
    const r = await verifyMcpToken(req(token))
    expect(resolveMemberMcpActor).toHaveBeenCalledWith(token)
    expect(r.ok && r.actor.scope?.ownerUserId).toBe('user-a')
  })
})

describe('verifyMcpToken without the member key store (pre-058 clone)', () => {
  it('a member-shaped token gets 401, not a 500, when the lookup throws', async () => {
    process.env.RING_MCP_ACCESS_KEY = 'env-key-1'
    resolveMemberMcpActor.mockRejectedValueOnce(new Error('relation "mcp_access_keys" does not exist'))
    const { token } = generateMemberMcpToken()
    expect(await verifyMcpToken(req(token))).toEqual({ ok: false, error: 'Invalid service token', status: 401 })
    expect((await verifyMcpToken(req('env-key-1'))).ok).toBe(true)
  })
})

describe('scoped keys are denied outside email routes', () => {
  it('denies by default and checks required scopes', () => {
    expect(scopedActorDenial(memberActor as any)).toMatch(/limited to email CRM/)
    expect(scopedActorDenial(memberActor as any, { allowScoped: ['email:read'] })).toBeNull()
    expect(scopedActorDenial(memberActor as any, { allowScoped: ['email:draft'] })).toMatch(/lacks scope/)
    const envActor = { id: 's', email: 's', name: 's', role: 'superadmin' }
    expect(scopedActorDenial(envActor as any)).toBeNull()
  })

  it('a member key on a non-email route gets 403 and the handler never runs', async () => {
    const { token } = generateMemberMcpToken()
    resolveMemberMcpActor.mockResolvedValue({ ok: true, actor: memberActor })
    const handler = jest.fn(async () => ({ status: 200 }) as any)
    const route = withMcpGuard(handler)
    const res = (await route(req(token))) as any
    expect(res.status).toBe(403)
    expect(handler).not.toHaveBeenCalled()
  })

  it('a lapsed member key is refused', async () => {
    const { token } = generateMemberMcpToken()
    resolveMemberMcpActor.mockResolvedValue({ ok: false, error: 'Membership inactive', status: 403 })
    const handler = jest.fn()
    const res = (await withMcpGuard(handler, { allowScoped: ['email:read'] })(req(token))) as any
    expect(res.status).toBe(403)
    expect(handler).not.toHaveBeenCalled()
  })

  it('only email and store:vendor routes opt in to scoped keys', () => {
    const root = path.join(process.cwd(), 'app/api/mcp/v1')
    const files: string[] = []
    const walk = (dir: string) => {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name)
        if (entry.isDirectory()) walk(full)
        else if (/\.(ts|tsx)$/.test(entry.name)) files.push(full)
      }
    }
    walk(root)
    const optedIn = files.filter((f) => {
      const src = fs.readFileSync(f, 'utf8')
      return /allowScoped|EMAIL_READ_SCOPED/.test(src) && !f.includes(`${path.sep}_lib${path.sep}`)
    })
    expect(optedIn.length).toBeGreaterThanOrEqual(5)
    for (const f of optedIn) {
      const top = path.relative(root, f).split(path.sep)[0]
      expect(['email', 'store']).toContain(top)
      if (top === 'store') {
        expect(fs.readFileSync(f, 'utf8')).toMatch(/store:vendor|STORE_VENDOR_SCOPE/)
      }
    }
    // Every email route handler opts in (otherwise members could not read their CRM).
    const emailRoutes = files.filter(
      (f) => path.relative(root, f).split(path.sep)[0] === 'email' && f.endsWith('route.ts'),
    )
    for (const f of emailRoutes) {
      expect(fs.readFileSync(f, 'utf8')).toMatch(/EMAIL_READ_SCOPED|allowScoped/)
    }
  })
})
