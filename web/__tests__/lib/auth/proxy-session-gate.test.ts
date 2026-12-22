/**
 * @jest-environment node
 */
import fs from 'fs'
import path from 'path'
import {
  isPublicReadProtectedGroupPath,
  loginGateSearchParams,
  proxyAuthGate,
} from '@/lib/auth/proxy-session-gate'
import {
  authSessionTokenCookieName,
  hasAuthSessionCookie,
} from '@/lib/auth/auth-cookie-names'

const APP = path.join(process.cwd(), 'app/[locale]')

function samplePaths(route: string): string[] {
  if (route.includes('[[...')) {
    const base = route.replace(/\/\[\[\.\.\.[^\]]+\]\]/, '') || '/'
    return [base, `${base}/extra`]
  }
  return [route.replace(/\[[^\]]+\]/g, 'example')]
}

function pagesUnder(dir: string, urlPrefix: string): string[] {
  const root = path.join(APP, dir)
  const out: string[] = []
  const walk = (current: string) => {
    for (const entry of fs.readdirSync(current, { withFileTypes: true })) {
      const full = path.join(current, entry.name)
      if (entry.isDirectory()) walk(full)
      else if (entry.name === 'page.tsx') {
        const relative = full.slice(root.length).replace(/\/page\.tsx$/, '').replace(/\\/g, '/')
        out.push(`${urlPrefix}${relative}` || '/')
      }
    }
  }
  walk(root)
  return out
}

describe('proxyAuthGate', () => {
  it('matches every protected, admin, and confidential page', () => {
    const cases: Array<{ dir: string; prefix: string; gate: 'callbackUrl' | 'bare' }> = [
      { dir: '(protected)', prefix: '', gate: 'callbackUrl' },
      { dir: 'admin', prefix: '/admin', gate: 'bare' },
      { dir: 'confidential', prefix: '/confidential', gate: 'bare' },
      { dir: '(account)', prefix: '', gate: 'bare' },
    ]
    const misses: string[] = []
    for (const { dir, prefix, gate } of cases) {
      for (const route of pagesUnder(dir, prefix)) {
        for (const sample of samplePaths(route)) {
          const expected = isPublicReadProtectedGroupPath(sample) ? null : gate
          const got = proxyAuthGate(sample)
          if (got !== expected) misses.push(`${sample} → ${String(got)}, expected ${String(expected)}`)
        }
      }
    }
    expect(misses).toEqual([])
  })

  it('leaves public siblings and the login route itself alone', () => {
    expect(proxyAuthGate('/login')).toBeNull()
    expect(proxyAuthGate('/login/onboarding')).toBeNull()
    expect(proxyAuthGate('/membership')).toBeNull()
    expect(proxyAuthGate('/news')).toBeNull()
    expect(proxyAuthGate('/news/example')).toBeNull()
    expect(proxyAuthGate('/news/categories')).toBeNull()
    expect(proxyAuthGate('/entities/status/approve/ok')).toBeNull()
    expect(proxyAuthGate('/opportunities/status/approve/ok')).toBeNull()
    expect(proxyAuthGate('/notifications/status/read/ok')).toBeNull()
    expect(proxyAuthGate('/wallet')).toBe('callbackUrl')
    expect(proxyAuthGate('/notifications')).toBe('callbackUrl')
    expect(proxyAuthGate('/news/example/revise')).toBe('callbackUrl')
    expect(proxyAuthGate('/membership/manage')).toBe('callbackUrl')
    expect(proxyAuthGate('/admin')).toBe('bare')
    expect(proxyAuthGate('/confidential/entities')).toBe('bare')
    expect(proxyAuthGate('/profile')).toBe('callbackUrl')
    expect(proxyAuthGate('/account')).toBe('bare')
    expect(proxyAuthGate('/account/suspended')).toBe('bare')
    expect(proxyAuthGate('/store/settings')).toBe('callbackUrl')
    expect(proxyAuthGate('/store')).toBeNull()
  })

  it('sends a bare gate to login with no return query', () => {
    const bare = loginGateSearchParams({
      gate: 'bare',
      stripped: '/account/suspended',
      pathname: '/account/suspended',
      search: '',
    })
    expect(bare.toString()).toBe('')
    const store = loginGateSearchParams({
      gate: 'callbackUrl',
      stripped: '/store/settings',
      pathname: '/store/settings',
      search: '',
    })
    expect(store.get('callbackUrl')).toBe('/store/settings')
    expect(store.get('from')).toBeNull()
  })
})

describe('hasAuthSessionCookie', () => {
  it('sees the configured cookie and its numbered chunks, not a legacy name', () => {
    const configured = authSessionTokenCookieName(false)
    expect(hasAuthSessionCookie([{ name: configured, value: 'jwt' }], false)).toBe(true)
    expect(
      hasAuthSessionCookie(
        [
          { name: `${configured}.0`, value: 'aa' },
          { name: `${configured}.1`, value: 'bb' },
        ],
        false,
      ),
    ).toBe(true)
    expect(hasAuthSessionCookie([{ name: 'authjs.session-token', value: 'jwt' }], false)).toBe(false)
    expect(hasAuthSessionCookie([{ name: configured, value: '' }], false)).toBe(false)
  })
})
