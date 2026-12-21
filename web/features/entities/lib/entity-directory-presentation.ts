import type { MediaDerivatives } from '@/lib/file/interfaces/IFileService'
import { pickImageSrc } from '@/lib/file/media-asset'
import type { EntityGalleryImage } from '@/features/entities/types'
import { galleryFromUrlList, type GenerativeGalleryValue } from '@/features/generative-media/types'
import { isRecognizedEntityType } from '@/lib/entities/legacy-entity-type-map'

export type EntityDirectorySource = {
  name?: string
  shortDescription?: string
  description?: unknown
  logo?: string | null
  storeLogo?: unknown
  type?: string
  gallery?: unknown
}

export type EntityDirectoryFields = {
  name: string
  shortDescription: string
  logo: string
  cover: string
  /** Original gallery URL, used when the display derivative fails to load. */
  coverOriginal: string
  type: string
  initial: string
}

function text(value: unknown): string {
  return typeof value === 'string' ? value.trim() : ''
}

function httpUrl(value: unknown): string {
  const url = text(value)
  return /^https?:\/\//i.test(url) ? url : ''
}

/** First letter of the entity name, for the round logo fallback. */
export function entityDirectoryInitial(name: string): string {
  const match = name.trim().match(/\p{L}|\p{N}/u)
  return match ? match[0].toUpperCase() : '?'
}

/**
 * Localized catalog label when one exists. Unrecognized stored types
 * (`vendor-store`) stay as stored instead of collapsing to "Other".
 */
export function entityDirectoryTypeLabel(
  type: string,
  lookup: (key: string) => string | undefined,
): string {
  const stored = type.trim()
  if (!stored) return ''
  return lookup(`types.${stored}`) || stored
}

function galleryEntries(gallery: unknown): EntityGalleryImage[] {
  if (!Array.isArray(gallery)) return []
  const entries: EntityGalleryImage[] = []
  for (const item of gallery) {
    if (typeof item === 'string') {
      const url = httpUrl(item)
      if (url) entries.push({ description: '', url })
      continue
    }
    if (!item || typeof item !== 'object') continue
    const record = item as Record<string, unknown>
    const url = httpUrl(record.url) || httpUrl(record.originalUrl)
    if (!url) continue
    const derivatives =
      record.derivatives && typeof record.derivatives === 'object'
        ? (record.derivatives as MediaDerivatives)
        : undefined
    entries.push({
      description: text(record.description),
      url,
      ...(derivatives ? { derivatives } : {}),
    })
  }
  return entries
}

/**
 * Gallery URLs dropped by a saved replacement.
 * Logo and storeLogo stay even when the same URL leaves the gallery.
 */
export function removedGalleryFileUrls(
  previous: unknown,
  next: unknown,
  keepUrls: Array<string | null | undefined> = [],
): string[] {
  const kept = new Set(
    keepUrls.map((url) => (typeof url === 'string' ? url.trim() : '')).filter(Boolean),
  )
  const nextUrls = new Set(galleryEntries(next).map((entry) => entry.url))
  const removed: string[] = []
  const seen = new Set<string>()
  for (const url of galleryEntries(previous).map((entry) => entry.url)) {
    if (nextUrls.has(url) || kept.has(url) || seen.has(url)) continue
    seen.add(url)
    removed.push(url)
  }
  return removed
}

function coverUrl(entry: EntityGalleryImage | undefined): string {
  if (!entry) return ''
  return pickImageSrc({ url: entry.url, derivatives: entry.derivatives }, 'og') || entry.url
}

/** Canonical card fields, with vendor JSONB fallbacks when those fields were never copied. */
export function entityDirectoryFields(entity: EntityDirectorySource): EntityDirectoryFields {
  const name = text(entity.name)
  const shortDescription = text(entity.shortDescription) || text(entity.description)
  const explicitLogo = typeof entity.logo === 'string' ? entity.logo.trim() : undefined
  const logo = explicitLogo !== undefined ? httpUrl(explicitLogo) : httpUrl(entity.storeLogo)
  const type = text(entity.type)
  const firstPhoto = galleryEntries(entity.gallery)[0]
  return {
    name,
    shortDescription,
    logo,
    cover: coverUrl(firstPhoto),
    coverOriginal: firstPhoto?.url || '',
    type,
    initial: entityDirectoryInitial(name),
  }
}

export function galleryValueFromStored(gallery: unknown): GenerativeGalleryValue {
  const entries = galleryEntries(gallery)
  if (entries.length === 0) return galleryFromUrlList([])
  return {
    items: entries.map((entry, index) => ({
      id: `stored_${index}`,
      originalUrl: entry.url,
      webpUrl: entry.derivatives?.og || entry.derivatives?.hero?.webp,
      derivatives: entry.derivatives,
      contentType: 'image/jpeg',
      source: 'upload' as const,
      enabled: true,
      isPrimary: index === 0,
    })),
  }
}

function previousByUrl(previous: EntityGalleryImage[]): Map<string, EntityGalleryImage> {
  const map = new Map<string, EntityGalleryImage>()
  for (const entry of previous) {
    if (entry.url) map.set(entry.url, entry)
  }
  return map
}

function withCarriedDescription(
  url: string,
  previous: Map<string, EntityGalleryImage>,
  derivatives?: MediaDerivatives,
): EntityGalleryImage {
  const carried = previous.get(url)
  const nextDerivatives = derivatives || carried?.derivatives
  return {
    description: carried?.description || '',
    url,
    ...(nextDerivatives ? { derivatives: nextDerivatives } : {}),
  }
}

function galleryFromJson(
  raw: string,
  previous: Map<string, EntityGalleryImage>,
): EntityGalleryImage[] | undefined {
  if (!raw) return undefined
  let parsed: unknown
  try {
    parsed = JSON.parse(raw)
  } catch {
    return undefined
  }
  if (!parsed || typeof parsed !== 'object' || !Array.isArray((parsed as { items?: unknown }).items)) {
    return undefined
  }
  const items = (parsed as { items: unknown[] }).items
  const enabled = items.flatMap((item) => {
    if (!item || typeof item !== 'object') return []
    const record = item as Record<string, unknown>
    if (record.enabled === false) return []
    const url = httpUrl(record.originalUrl) || httpUrl(record.url)
    if (!url) return []
    const derivatives =
      record.derivatives && typeof record.derivatives === 'object'
        ? (record.derivatives as MediaDerivatives)
        : undefined
    return [{ url, derivatives, isPrimary: record.isPrimary === true }]
  })
  const primaryIndex = enabled.findIndex((item) => item.isPrimary)
  const ordered =
    primaryIndex > 0
      ? [enabled[primaryIndex], ...enabled.filter((_, index) => index !== primaryIndex)]
      : enabled
  return ordered.map((item) => withCarriedDescription(item.url, previous, item.derivatives))
}

/**
 * `undefined` means the form did not include a gallery field (leave stored gallery alone).
 * An empty array means the owner removed every photo.
 */
export function parseEntityGalleryField(
  photosField: FormDataEntryValue | null,
  galleryJsonField: FormDataEntryValue | null,
  previous: EntityGalleryImage[] = [],
): EntityGalleryImage[] | undefined {
  if (photosField === null && galleryJsonField === null) return undefined
  const carried = previousByUrl(galleryEntries(previous))
  const fromJson = galleryFromJson(typeof galleryJsonField === 'string' ? galleryJsonField.trim() : '', carried)
  if (fromJson !== undefined) return fromJson
  const raw = typeof photosField === 'string' ? photosField.trim() : ''
  if (!raw) return []
  const urls = raw
    .split(',')
    .map((url) => httpUrl(url))
    .filter(Boolean)
  return urls.map((url) => withCarriedDescription(url, carried))
}

/** `undefined` leaves the stored logo. `''` is an explicit removal. */
export function parseEntityLogoField(value: FormDataEntryValue | null): string | undefined {
  if (value === null) return undefined
  const raw = typeof value === 'string' ? value.trim() : ''
  if (!raw) return ''
  return httpUrl(raw) || undefined
}

/**
 * Keep stored vertical types the catalog select cannot represent.
 * A named catalog choice still replaces them.
 */
export function submittedEntityType(stored: string, submitted: string): string {
  const next = submitted.trim()
  const current = stored.trim()
  if (!next) return current
  if (!isRecognizedEntityType(current) && next === 'other' && current && current !== 'other') {
    return current
  }
  return next
}

/**
 * A vendor row can exist with no location. Do not block a media save on that gap.
 * Clearing a location that was already stored is still rejected.
 */
export function submittedEntityLocation(
  stored: string,
  submitted: string,
): { value: string; missing: boolean } {
  const current = stored.trim()
  const next = submitted.trim()
  if (!next && current) return { value: current, missing: true }
  return { value: next, missing: false }
}
