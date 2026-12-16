import { lookup as dnsLookup } from 'node:dns/promises'
import { isIP } from 'node:net'
import { isPrivateAddress } from '@/features/email-crm/lib/unsubscribe-rfc8058'

/** Matches upload-core mood:track allowedTypes and maxSizeBytes. */
export const MOOD_TRACK_AUDIO_TYPES = [
  'audio/mpeg',
  'audio/mp3',
  'audio/wav',
  'audio/ogg',
  'audio/webm',
  'audio/mp4',
  'audio/x-m4a',
  'audio/aac',
] as const

export const MOOD_TRACK_MAX_BYTES = 40 * 1024 * 1024
const MAX_REDIRECTS = 2
const TIMEOUT_MS = 15_000

export type LookupAll = (
  hostname: string,
  options: { all: true; verbatim: true }
) => Promise<Array<{ address: string }>>

function bareHost(hostname: string): string {
  return hostname.replace(/^\[|\]$/g, '').toLowerCase()
}

export async function assertPublicHttpsUrl(
  rawUrl: string,
  lookup: LookupAll = dnsLookup
): Promise<URL> {
  let url: URL
  try {
    url = new URL(rawUrl)
  } catch {
    throw new Error('Invalid audio URL')
  }
  if (url.protocol !== 'https:') throw new Error('Audio import requires HTTPS')
  if (url.username || url.password) throw new Error('Audio URLs with userinfo are not allowed')
  const hostname = bareHost(url.hostname)
  if (
    hostname === 'localhost' ||
    hostname.endsWith('.local') ||
    hostname.endsWith('.internal')
  ) {
    throw new Error('Private audio host is not allowed')
  }
  if (isIP(hostname)) {
    if (isPrivateAddress(hostname)) throw new Error('Private audio address is not allowed')
    return url
  }
  const addresses = await lookup(hostname, { all: true, verbatim: true })
  if (addresses.length === 0 || addresses.some((item) => isPrivateAddress(item.address))) {
    throw new Error('Audio host resolves to a private address')
  }
  return url
}

function mimeOf(header: string | null): string {
  return (header || '').split(';')[0].trim().toLowerCase()
}

function filenameFor(url: URL, contentType: string): string {
  const last = decodeURIComponent(url.pathname.split('/').pop() || '').replace(/[^\w.\-]+/g, '')
  if (last.includes('.')) return last.slice(0, 80)
  const ext =
    contentType === 'audio/wav'
      ? 'wav'
      : contentType === 'audio/ogg'
        ? 'ogg'
        : contentType === 'audio/webm'
          ? 'webm'
          : contentType === 'audio/mp4' || contentType === 'audio/x-m4a' || contentType === 'audio/aac'
            ? 'm4a'
            : 'mp3'
  return `track.${ext}`
}

async function readCapped(response: Response): Promise<Uint8Array> {
  if (!response.body) throw new Error('Audio response was empty')
  const reader = response.body.getReader()
  const chunks: Uint8Array[] = []
  let total = 0
  while (true) {
    const { done, value } = await reader.read()
    if (done) break
    total += value.byteLength
    if (total > MOOD_TRACK_MAX_BYTES) {
      await reader.cancel()
      throw new Error('Audio file is larger than 40 MB')
    }
    chunks.push(value)
  }
  const bytes = new Uint8Array(total)
  let offset = 0
  for (const chunk of chunks) {
    bytes.set(chunk, offset)
    offset += chunk.byteLength
  }
  return bytes
}

export async function fetchPublicAudio(
  rawUrl: string,
  options: { lookup?: LookupAll; fetchImpl?: typeof fetch } = {}
): Promise<{ bytes: Uint8Array; contentType: string; filename: string }> {
  const lookup = options.lookup ?? dnsLookup
  const fetchImpl = options.fetchImpl ?? fetch
  let current = await assertPublicHttpsUrl(rawUrl, lookup)
  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    const response = await fetchImpl(current.href, {
      method: 'GET',
      redirect: 'manual',
      signal: AbortSignal.timeout(TIMEOUT_MS),
    })
    const status = response.status
    if (status >= 300 && status < 400) {
      if (hop === MAX_REDIRECTS) throw new Error('Too many redirects')
      const location = response.headers.get('location')
      if (!location) throw new Error('Redirect had no location')
      current = await assertPublicHttpsUrl(new URL(location, current).href, lookup)
      continue
    }
    if (!response.ok) throw new Error(`Audio host returned ${status}`)
    const contentType = mimeOf(response.headers.get('content-type'))
    if (!(MOOD_TRACK_AUDIO_TYPES as readonly string[]).includes(contentType)) {
      throw new Error('URL is not an audio file')
    }
    const bytes = await readCapped(response)
    if (bytes.byteLength === 0) throw new Error('Audio response was empty')
    return { bytes, contentType, filename: filenameFor(current, contentType) }
  }
  throw new Error('Too many redirects')
}
