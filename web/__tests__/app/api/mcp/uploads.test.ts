/**
 * @jest-environment node
 *
 * POST /api/mcp/v1/uploads (ring-file-upload, ring-media-upload).
 */
jest.mock('server-only', () => ({}))
jest.mock('next/server', () => ({
  NextResponse: {
    json: (body: unknown, init?: { status?: number; headers?: Record<string, string> }) => ({
      status: init?.status ?? 200,
      body,
      headers: new Headers(init?.headers),
    }),
  },
}))

const verifyMcpToken = jest.fn()
jest.mock('@/lib/auth/service-token', () => ({
  verifyMcpToken: (...a: unknown[]) => verifyMcpToken(...a),
}))

const executeUnifiedUpload = jest.fn()
jest.mock('@/lib/uploads/server/upload-core', () => ({
  executeUnifiedUpload: (...a: unknown[]) => executeUnifiedUpload(...a),
}))

const consumeRateLimit = jest.fn()
jest.mock('@/lib/redis/rate-limit', () => ({
  consumeRateLimit: (...a: unknown[]) => consumeRateLimit(...a),
}))

import { POST } from '@/app/api/mcp/v1/uploads/route'
import { resolveDerivativesProfileForPurpose } from '@/lib/file/derivatives-profile'

const serviceActor = { id: 'ring-mcp-service', email: 'x@y', name: 'svc', role: 'superadmin' }

type Part = { name: string; value: string | Blob; filename?: string }

/** jsdom Request drops headers and formData here, so hand the route a minimal request shape. */
function fakeRequest(contentType: string, form: FormData | null) {
  return {
    headers: new Headers({ authorization: 'Bearer test', 'content-type': contentType }),
    formData: async () => {
      if (!form) throw new Error('not multipart')
      return form
    },
  } as unknown as Request
}

function multipart(parts: Part[]): Request {
  const form = new FormData()
  for (const p of parts) {
    if (typeof p.value === 'string') form.append(p.name, p.value)
    else form.append(p.name, p.value, p.filename)
  }
  return fakeRequest('multipart/form-data; boundary=x', form)
}

const png = (bytes = 16) => new Blob([new Uint8Array(bytes)], { type: 'image/png' })

async function call(req: Request) {
  const res = (await POST(req as never)) as unknown as { status: number; body?: unknown; headers: Headers; json?: () => Promise<unknown> }
  const body = res.body
  return { status: res.status, body: body as any, headers: res.headers }
}

const okResult = {
  success: true,
  purpose: 'news:image',
  url: 'https://cdn.test/files/abc',
  downloadUrl: 'https://cdn.test/files/abc',
  filename: 'og.png',
  size: 16,
  contentType: 'image/png',
  uploadedAt: 'now',
  provider: 'ring_filebase',
  objectKey: 'ring/news/image/x.png',
  fileId: 'abc',
  derivatives: { og: 'https://cdn.test/files/abc_v_og.jpg' },
}

let info: jest.SpyInstance

beforeEach(() => {
  jest.clearAllMocks()
  verifyMcpToken.mockResolvedValue({ ok: true, actor: serviceActor })
  consumeRateLimit.mockResolvedValue({ ok: true, remaining: 10, resetAt: Date.now() + 1000, backend: 'memory' })
  executeUnifiedUpload.mockResolvedValue(okResult)
  info = jest.spyOn(console, 'info').mockImplementation(() => {})
})

afterEach(() => info.mockRestore())

describe('POST /api/mcp/v1/uploads auth', () => {
  it('returns 401 when the bearer token is missing or invalid', async () => {
    verifyMcpToken.mockResolvedValue({ ok: false, error: 'Missing Bearer token', status: 401 })
    const r = await call(multipart([{ name: 'file', value: png(), filename: 'a.png' }, { name: 'kind', value: 'media' }, { name: 'purpose', value: 'news:image' }]))
    expect(r.status).toBe(401)
    expect(executeUnifiedUpload).not.toHaveBeenCalled()
  })

  it('returns 403 for scoped rmk_ member keys', async () => {
    verifyMcpToken.mockResolvedValue({
      ok: true,
      actor: { ...serviceActor, scope: { kind: 'owner', ownerUserId: 'u1', scopes: ['email:read'], keyId: 'k1' } },
    })
    const r = await call(multipart([{ name: 'file', value: png(), filename: 'a.png' }, { name: 'kind', value: 'media' }, { name: 'purpose', value: 'news:image' }]))
    expect(r.status).toBe(403)
    expect(executeUnifiedUpload).not.toHaveBeenCalled()
  })
})

describe('POST /api/mcp/v1/uploads validation', () => {
  it('rejects non-multipart bodies', async () => {
    const req = fakeRequest('application/json', null)
    const r = await call(req)
    expect(r.status).toBe(400)
    expect(r.body.reasonCode).toBe('BAD_CONTENT_TYPE')
  })

  it('rejects sourceUrl', async () => {
    const r = await call(multipart([{ name: 'sourceUrl', value: 'https://example.com/a.png' }, { name: 'kind', value: 'media' }, { name: 'purpose', value: 'news:image' }]))
    expect(r.status).toBe(400)
    expect(r.body.reasonCode).toBe('SOURCE_URL_UNSUPPORTED')
  })

  it('rejects a missing kind', async () => {
    const r = await call(multipart([{ name: 'file', value: png(), filename: 'a.png' }, { name: 'purpose', value: 'news:image' }]))
    expect(r.status).toBe(400)
    expect(r.body.reasonCode).toBe('INVALID_KIND')
  })

  it.each(['profile:kyc', 'verification:document', 'refmagic:temp-docx', 'refmagic:output-docx'])(
    'refuses %s for both kinds',
    async (purpose) => {
      for (const kind of ['file', 'media']) {
        const r = await call(multipart([{ name: 'file', value: png(), filename: 'a.png' }, { name: 'kind', value: kind }, { name: 'purpose', value: purpose }]))
        expect(r.status).toBe(400)
        expect(r.body.reasonCode).toBe('PURPOSE_NOT_ALLOWED')
      }
    },
  )

  it('enforces the per-kind purpose allowlist', async () => {
    const r = await call(multipart([{ name: 'file', value: png(), filename: 'a.png' }, { name: 'kind', value: 'file' }, { name: 'purpose', value: 'news:image' }]))
    expect(r.status).toBe(400)
    expect(r.body.reasonCode).toBe('PURPOSE_NOT_ALLOWED')
  })

  it('requires conversationId for chat:attachment', async () => {
    const pdf = new Blob([new Uint8Array(8)], { type: 'application/pdf' })
    const r = await call(multipart([{ name: 'file', value: pdf, filename: 'a.pdf' }, { name: 'kind', value: 'file' }, { name: 'purpose', value: 'chat:attachment' }]))
    expect(r.status).toBe(400)
    expect(r.body.reasonCode).toBe('MISSING_SCOPE')
  })

  it('rejects a missing file', async () => {
    const r = await call(multipart([{ name: 'kind', value: 'media' }, { name: 'purpose', value: 'news:image' }]))
    expect(r.status).toBe(400)
    expect(r.body.reasonCode).toBe('NO_FILE')
  })

  it('refuses SVG by content type and by extension', async () => {
    const svg = new Blob(['<svg/>'], { type: 'image/svg+xml' })
    let r = await call(multipart([{ name: 'file', value: svg, filename: 'a.svg' }, { name: 'kind', value: 'media' }, { name: 'purpose', value: 'news:image' }]))
    expect(r.status).toBe(415)
    expect(r.body.reasonCode).toBe('SVG_NOT_ALLOWED')
    r = await call(multipart([{ name: 'file', value: png(), filename: 'a.svg' }, { name: 'kind', value: 'media' }, { name: 'purpose', value: 'news:image' }]))
    expect(r.status).toBe(415)
    expect(executeUnifiedUpload).not.toHaveBeenCalled()
  })

  it('rejects kind/type mismatch', async () => {
    const pdf = new Blob([new Uint8Array(8)], { type: 'application/pdf' })
    let r = await call(multipart([{ name: 'file', value: pdf, filename: 'a.pdf' }, { name: 'kind', value: 'media' }, { name: 'purpose', value: 'news:image' }]))
    expect(r.status).toBe(415)
    expect(r.body.reasonCode).toBe('KIND_MISMATCH')
    r = await call(multipart([{ name: 'file', value: png(), filename: 'a.png' }, { name: 'kind', value: 'file' }, { name: 'purpose', value: 'file:document' }]))
    expect(r.status).toBe(415)
  })

  it('rejects a video sent as news:image', async () => {
    const mp4 = new Blob([new Uint8Array(8)], { type: 'video/mp4' })
    const r = await call(multipart([{ name: 'file', value: mp4, filename: 'a.mp4' }, { name: 'kind', value: 'media' }, { name: 'purpose', value: 'news:image' }]))
    expect(r.status).toBe(415)
    expect(r.body.reasonCode).toBe('PURPOSE_TYPE_MISMATCH')
  })

  it('returns 413 over the cap: 10 MB image, 5 MB avatar, 50 MB video, 25 MB document', async () => {
    const cases: Array<[string, string, string, number]> = [
      ['media', 'news:image', 'image/png', 10],
      ['media', 'profile:avatar', 'image/png', 5],
      ['media', 'news:video', 'video/mp4', 50],
      ['file', 'file:document', 'application/pdf', 25],
    ]
    for (const [kind, purpose, type, mb] of cases) {
      const blob = new Blob([new Uint8Array(mb * 1024 * 1024 + 1)], { type })
      const r = await call(multipart([{ name: 'file', value: blob, filename: 'big' }, { name: 'kind', value: kind }, { name: 'purpose', value: purpose }]))
      expect(r.status).toBe(413)
      expect(r.body.reasonCode).toBe('FILE_TOO_LARGE')
    }
    expect(executeUnifiedUpload).not.toHaveBeenCalled()
  })

  it('returns 429 with Retry-After when rate limited', async () => {
    consumeRateLimit.mockResolvedValue({ ok: false, remaining: 0, resetAt: Date.now() + 30_000, backend: 'memory' })
    const r = await call(multipart([{ name: 'file', value: png(), filename: 'a.png' }, { name: 'kind', value: 'media' }, { name: 'purpose', value: 'news:image' }]))
    expect(r.status).toBe(429)
    expect(r.body.retryAfter).toBeGreaterThan(0)
    expect([...r.headers.entries()].map(([k]) => k.toLowerCase())).toContain('retry-after')
    expect(consumeRateLimit).toHaveBeenCalledWith('mcp:uploads:ring-mcp-service:media', 30, 60_000)
  })
})

describe('POST /api/mcp/v1/uploads success', () => {
  it('passes the MCP actor into upload-core and returns the asset shape for images', async () => {
    const r = await call(
      multipart([
        { name: 'file', value: png(), filename: 'blob' },
        { name: 'kind', value: 'media' },
        { name: 'purpose', value: 'news:image' },
        { name: 'filename', value: 'og.png' },
      ]),
    )
    expect(r.status).toBe(201)
    const input = executeUnifiedUpload.mock.calls[0][0]
    expect(input.actor).toEqual({ userId: 'ring-mcp-service', role: 'superadmin' })
    expect(input.meta.purpose).toBe('news:image')
    expect(input.file.name).toBe('og.png')
    expect(r.body).toEqual({
      success: true,
      data: {
        url: okResult.url,
        fileId: 'abc',
        contentType: 'image/png',
        bytes: 16,
        derivatives: okResult.derivatives,
        purpose: 'news:image',
        provider: 'ring_filebase',
        objectKey: okResult.objectKey,
        asset: { url: okResult.url, fileId: 'abc', derivatives: okResult.derivatives },
      },
    })
    expect(info).toHaveBeenCalledWith(expect.stringContaining('"event":"mcp_upload"'))
  })

  it('uses 60/min for kind file and omits asset for documents', async () => {
    executeUnifiedUpload.mockResolvedValue({
      ...okResult,
      purpose: 'file:document',
      contentType: 'application/pdf',
      fileId: 'doc1',
      derivatives: undefined,
    })
    const pdf = new Blob([new Uint8Array(8)], { type: 'application/pdf' })
    const r = await call(multipart([{ name: 'file', value: pdf, filename: 'a.pdf' }, { name: 'kind', value: 'file' }, { name: 'purpose', value: 'file:document' }]))
    expect(r.status).toBe(201)
    expect(consumeRateLimit).toHaveBeenCalledWith('mcp:uploads:ring-mcp-service:file', 60, 60_000)
    expect(r.body.data.asset).toBeUndefined()
    expect(r.body.data.fileId).toBe('doc1')
  })

  it('maps storage failure to 502 and keeps reasonCode', async () => {
    executeUnifiedUpload.mockResolvedValue({ success: false, statusCode: 500, error: 'Upload failed', reasonCode: 'UPLOAD_FAILED' })
    const r = await call(multipart([{ name: 'file', value: png(), filename: 'a.png' }, { name: 'kind', value: 'media' }, { name: 'purpose', value: 'news:image' }]))
    expect(r.status).toBe(502)
    expect(r.body.reasonCode).toBe('UPLOAD_FAILED')
  })

  it('keeps upload-core rejection status and reasonCode', async () => {
    executeUnifiedUpload.mockResolvedValue({ success: false, statusCode: 400, error: 'File type x is not allowed', reasonCode: 'UPLOAD_REJECTED' })
    const r = await call(multipart([{ name: 'file', value: png(), filename: 'a.png' }, { name: 'kind', value: 'media' }, { name: 'purpose', value: 'news:image' }]))
    expect(r.status).toBe(400)
    expect(r.body.reasonCode).toBe('UPLOAD_REJECTED')
  })
})

describe('derivative profiles for new purposes', () => {
  it('maps news images to news and video, audio, documents to none', () => {
    expect(resolveDerivativesProfileForPurpose('news:image', 'image/png')).toBe('news')
    expect(resolveDerivativesProfileForPurpose('news:gallery', 'image/jpeg')).toBe('news')
    expect(resolveDerivativesProfileForPurpose('news:video', 'video/mp4')).toBe('none')
    expect(resolveDerivativesProfileForPurpose('news:audio', 'audio/mpeg')).toBe('none')
    expect(resolveDerivativesProfileForPurpose('file:document', 'application/pdf')).toBe('none')
  })
})
