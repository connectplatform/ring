/**
 * @jest-environment node
 */
import { publicOrigin, publicRequestUrl } from '@/lib/proxy-intl'

describe('publicOrigin', () => {
  const previous = {
    AUTH_URL: process.env.AUTH_URL,
    NEXTAUTH_URL: process.env.NEXTAUTH_URL,
    NEXT_PUBLIC_APP_URL: process.env.NEXT_PUBLIC_APP_URL,
    NEXT_PUBLIC_SITE_URL: process.env.NEXT_PUBLIC_SITE_URL,
  }

  beforeEach(() => {
    delete process.env.AUTH_URL
    delete process.env.NEXTAUTH_URL
    delete process.env.NEXT_PUBLIC_APP_URL
    delete process.env.NEXT_PUBLIC_SITE_URL
  })

  afterAll(() => {
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) delete process.env[key]
      else process.env[key] = value
    }
  })

  function request(headers: Record<string, string>, url = 'https://localhost:3000/wallet?x=1') {
    return { headers: new Headers(headers), nextUrl: new URL(url) }
  }

  it('trusts the forwarded apex and www hosts', () => {
    process.env.AUTH_URL = 'https://cherkasy.app'
    expect(publicOrigin(request({ 'x-forwarded-host': 'cherkasy.app', 'x-forwarded-proto': 'https' }))).toBe(
      'https://cherkasy.app',
    )
    expect(
      publicOrigin(request({ 'x-forwarded-host': 'www.cherkasy.app', 'x-forwarded-proto': 'https' })),
    ).toBe('https://www.cherkasy.app')
  })

  it('rejects a foreign host and a vendor subdomain', () => {
    process.env.AUTH_URL = 'https://cherkasy.app'
    const req = request({ 'x-forwarded-host': 'evil.example', 'x-forwarded-proto': 'https' })
    expect(publicOrigin(req)).toBe('https://cherkasy.app')
    expect(
      publicOrigin(request({ 'x-forwarded-host': 'shop.cherkasy.app', 'x-forwarded-proto': 'https' })),
    ).toBe('https://cherkasy.app')
  })

  it('stamps x-url from the public origin, not the bind address', () => {
    process.env.AUTH_URL = 'https://cherkasy.app'
    const req = request({ 'x-forwarded-host': 'cherkasy.app', 'x-forwarded-proto': 'https' })
    expect(publicRequestUrl(req)).toBe('https://cherkasy.app/wallet?x=1')
  })

  it('keeps a direct localhost request on localhost when AUTH_URL is the public site', () => {
    process.env.AUTH_URL = 'https://cherkasy.app'
    const req = request({}, 'http://localhost:3000/wallet')
    expect(publicOrigin(req)).toBe('http://localhost:3000')
  })

  it('uses the configured origin when the bind address is loopback behind a proxy', () => {
    process.env.AUTH_URL = 'https://cherkasy.app'
    const req = request({ 'x-forwarded-host': 'localhost:3000', host: 'localhost:3000' }, 'https://localhost:3000/wallet')
    expect(publicOrigin(req)).toBe('https://cherkasy.app')
  })

  it('falls back to nextUrl.origin when no app origin is configured', () => {
    const req = request({}, 'http://127.0.0.1:3000/wallet')
    expect(publicOrigin(req)).toBe('http://127.0.0.1:3000')
  })
})
