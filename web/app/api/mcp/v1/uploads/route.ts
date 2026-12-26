import { NextRequest, NextResponse } from 'next/server'
import { withMcpGuard } from '@/app/api/mcp/v1/_lib/guard'
import { mcpOk } from '@/app/api/mcp/v1/_lib/respond'
import { executeUnifiedUpload } from '@/lib/uploads/server/upload-core'
import { consumeRateLimit } from '@/lib/redis/rate-limit'

/**
 * POST /api/mcp/v1/uploads: file and media upload for ring-mcp
 * (ring-file-upload, ring-media-upload).
 *
 * Platform RING_MCP_ACCESS_KEY only: no allowScoped, so rmk_ member keys get 403.
 * Multipart body: file, kind (file|media), purpose, optional filename,
 * contentType, entityId, productId, conversationId.
 * Storage goes through executeUnifiedUpload, so the clone's configured
 * storage provider applies and RingFileBase builds the derivative ladder.
 */

type Kind = 'file' | 'media'

const MB = 1024 * 1024

const MEDIA_IMAGE_PURPOSES = new Set([
  'news:image',
  'news:gallery',
  'entity:media',
  'nft:media',
  'profile:avatar',
  'entity:logo',
  'vendor:logo',
])

const MEDIA_PURPOSES = new Set([
  ...MEDIA_IMAGE_PURPOSES,
  'vendor:product-media',
  'news:video',
  'news:audio',
  'mood:track',
])

const FILE_PURPOSES = new Set(['file:document', 'chat:attachment', 'profile:cv', 'opportunity:cv'])

const AVATAR_LOGO_PURPOSES = new Set(['profile:avatar', 'entity:logo', 'vendor:logo'])

const RATE_LIMIT_WINDOW_MS = 60_000
const RATE_LIMIT_PER_KIND: Record<Kind, number> = { media: 30, file: 60 }

/** Route-level cap per purpose, checked before upload-core runs. */
function maxBytesFor(purpose: string, contentType: string): number {
  if (AVATAR_LOGO_PURPOSES.has(purpose)) return 5 * MB
  if (contentType.startsWith('video/') || contentType.startsWith('audio/')) return 50 * MB
  if (purpose === 'file:document' || purpose.endsWith(':cv') || purpose === 'chat:attachment') {
    return 25 * MB
  }
  if (contentType.startsWith('image/')) return 10 * MB
  return 25 * MB
}

function fail(error: string, status: number, reasonCode: string, extra?: Record<string, unknown>) {
  return NextResponse.json(
    { success: false, error, reasonCode, ...(extra || {}) },
    { status, headers: { 'Cache-Control': 'no-store' } },
  )
}

function field(form: FormData, name: string): string | undefined {
  const value = form.get(name)
  if (typeof value !== 'string') return undefined
  const trimmed = value.trim()
  return trimmed || undefined
}

function safeFilename(name: string | undefined, fallback: string): string {
  const base = (name || fallback || 'upload.bin').replace(/^.*[\\/]/, '').trim()
  return base.replace(/[^a-zA-Z0-9._-]/g, '_') || 'upload.bin'
}

function isSvg(contentType: string, filename: string): boolean {
  return contentType.includes('svg') || /\.svgz?$/i.test(filename)
}

export const POST = withMcpGuard(async (request: NextRequest, actor) => {
  const headerType = (request.headers.get('content-type') || '').toLowerCase()
  if (!headerType.includes('multipart/form-data')) {
    return fail('Expected multipart/form-data with a file field', 400, 'BAD_CONTENT_TYPE')
  }

  let form: FormData
  try {
    form = await request.formData()
  } catch {
    return fail('Could not parse multipart body', 400, 'BAD_MULTIPART')
  }

  if (form.has('sourceUrl')) {
    return fail('sourceUrl is not supported; send the file as multipart field "file"', 400, 'SOURCE_URL_UNSUPPORTED')
  }

  const kindRaw = field(form, 'kind')
  if (kindRaw !== 'file' && kindRaw !== 'media') {
    return fail('kind must be "file" or "media"', 400, 'INVALID_KIND')
  }
  const kind: Kind = kindRaw

  const purpose = field(form, 'purpose')
  if (!purpose) return fail('purpose is required', 400, 'MISSING_PURPOSE')

  const allowed = kind === 'media' ? MEDIA_PURPOSES : FILE_PURPOSES
  if (!allowed.has(purpose)) {
    return fail(`Purpose ${purpose} is not allowed for kind ${kind}`, 400, 'PURPOSE_NOT_ALLOWED')
  }

  const conversationId = field(form, 'conversationId')
  if (purpose === 'chat:attachment' && !conversationId) {
    return fail('conversationId is required for chat:attachment', 400, 'MISSING_SCOPE')
  }
  const productId = field(form, 'productId')
  if (purpose === 'vendor:product-media' && !productId) {
    return fail('productId is required for vendor:product-media', 400, 'MISSING_SCOPE')
  }

  const raw = form.get('file')
  if (!raw || typeof raw === 'string' || typeof (raw as Blob).arrayBuffer !== 'function') {
    return fail('No file provided', 400, 'NO_FILE')
  }
  const incoming = raw as File

  const filename = safeFilename(field(form, 'filename'), incoming.name)
  const contentType = (field(form, 'contentType') || incoming.type || 'application/octet-stream')
    .split(';')[0]
    .trim()
    .toLowerCase()

  if (isSvg(contentType, filename)) {
    return fail('SVG uploads are not allowed', 415, 'SVG_NOT_ALLOWED')
  }

  const isImage = contentType.startsWith('image/')
  const isAv = contentType.startsWith('video/') || contentType.startsWith('audio/')
  if (kind === 'media' && !isImage && !isAv) {
    return fail(`kind media accepts image, video or audio; got ${contentType}`, 415, 'KIND_MISMATCH')
  }
  if (kind === 'file' && (isImage || isAv)) {
    return fail(`kind file does not accept ${contentType}; use kind media`, 415, 'KIND_MISMATCH')
  }
  if (MEDIA_IMAGE_PURPOSES.has(purpose) && !isImage) {
    return fail(`Purpose ${purpose} accepts images only; got ${contentType}`, 415, 'PURPOSE_TYPE_MISMATCH')
  }
  if (purpose === 'news:video' && !contentType.startsWith('video/')) {
    return fail(`Purpose news:video accepts video only; got ${contentType}`, 415, 'PURPOSE_TYPE_MISMATCH')
  }
  if ((purpose === 'news:audio' || purpose === 'mood:track') && !contentType.startsWith('audio/')) {
    return fail(`Purpose ${purpose} accepts audio only; got ${contentType}`, 415, 'PURPOSE_TYPE_MISMATCH')
  }

  if (!incoming.size) return fail('Uploaded file is empty', 400, 'EMPTY_FILE')
  const maxBytes = maxBytesFor(purpose, contentType)
  if (incoming.size > maxBytes) {
    return fail(`File size exceeds maximum allowed size of ${maxBytes / MB}MB`, 413, 'FILE_TOO_LARGE')
  }

  const limit = await consumeRateLimit(
    `mcp:uploads:${actor.id}:${kind}`,
    RATE_LIMIT_PER_KIND[kind],
    RATE_LIMIT_WINDOW_MS,
  )
  if (!limit.ok) {
    const retryAfter = Math.max(1, Math.ceil((limit.resetAt - Date.now()) / 1000))
    const res = fail('Rate limit exceeded', 429, 'RATE_LIMITED', { retryAfter })
    res.headers.set('Retry-After', String(retryAfter))
    return res
  }

  const file =
    filename === incoming.name && contentType === incoming.type
      ? incoming
      : new File([await incoming.arrayBuffer()], filename, { type: contentType })

  const result = await executeUnifiedUpload({
    file,
    actor: { userId: actor.id, role: String(actor.role) },
    meta: {
      purpose,
      fileName: filename,
      scope: {
        entityId: field(form, 'entityId'),
        productId,
        conversationId,
      },
    },
  })

  if (result.success === false) {
    const status =
      result.reasonCode === 'UPLOAD_FAILED' ? 502 : result.statusCode === 401 ? 403 : result.statusCode
    console.info(
      JSON.stringify({
        event: 'mcp_upload',
        ok: false,
        actorId: actor.id,
        kind,
        purpose,
        bytes: incoming.size,
        contentType,
        reasonCode: result.reasonCode,
        status,
      }),
    )
    return fail(result.error, status, result.reasonCode)
  }

  console.info(
    JSON.stringify({
      event: 'mcp_upload',
      ok: true,
      actorId: actor.id,
      kind,
      purpose: result.purpose,
      fileId: result.fileId,
      objectKey: result.objectKey,
      bytes: result.size,
      contentType: result.contentType,
      provider: result.provider,
    }),
  )

  const storedType = result.contentType || contentType
  return mcpOk(
    {
      url: result.url,
      fileId: result.fileId,
      contentType: storedType,
      bytes: result.size,
      derivatives: result.derivatives,
      purpose: result.purpose,
      provider: result.provider,
      objectKey: result.objectKey,
      ...(storedType.startsWith('image/')
        ? {
            asset: {
              url: result.url,
              ...(result.fileId ? { fileId: result.fileId } : {}),
              ...(result.derivatives ? { derivatives: result.derivatives } : {}),
            },
          }
        : {}),
    },
    201,
  )
})
