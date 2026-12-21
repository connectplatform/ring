import { describe, expect, it } from '@jest/globals'
import {
  entityDirectoryFields,
  entityDirectoryInitial,
  entityDirectoryTypeLabel,
  parseEntityGalleryField,
  removedGalleryFileUrls,
  parseEntityLogoField,
  submittedEntityLocation,
  submittedEntityType,
} from '@/features/entities/lib/entity-directory-presentation'

describe('entity directory presentation', () => {
  it('uses the first letter of the name as the logo fallback', () => {
    expect(entityDirectoryInitial('WOW CK.UA Web Studio')).toBe('W')
    expect(entityDirectoryInitial('  щастя')).toBe('Щ')
    expect(entityDirectoryInitial('')).toBe('?')
  })

  it('keeps an unrecognized stored type and translates catalog types', () => {
    const lookup = (key: string) => (key === 'types.technologySoftware' ? 'Technology' : undefined)
    expect(entityDirectoryTypeLabel('vendor-store', lookup)).toBe('vendor-store')
    expect(entityDirectoryTypeLabel('technologySoftware', lookup)).toBe('Technology')
  })

  it('uses a vendor-store translation when the locale provides one', () => {
    const lookup = (key: string) => (key === 'types.vendor-store' ? 'Магазин' : undefined)
    expect(entityDirectoryTypeLabel('vendor-store', lookup)).toBe('Магазин')
  })

  it('returns only gallery urls removed by the save, keeping the logo and store logo', () => {
    const previous = [
      { description: '', url: 'https://cdn.example/files/old' },
      { description: '', url: 'https://cdn.example/files/logo' },
      { description: '', url: 'https://cdn.example/files/kept' },
    ]
    const next = [{ description: '', url: 'https://cdn.example/files/kept' }]
    expect(
      removedGalleryFileUrls(previous, next, [
        'https://cdn.example/files/logo',
        'https://cdn.example/files/store',
      ]),
    ).toEqual(['https://cdn.example/files/old'])
  })

  it('prefers canonical copy and falls back to vendor fields only when they are absent', () => {
    expect(
      entityDirectoryFields({
        name: 'WOW',
        shortDescription: 'Web studio',
        description: 'Vendor blurb',
        logo: 'https://cdn.example/logo.png',
        storeLogo: 'https://cdn.example/store.png',
        type: 'vendor-store',
      }),
    ).toMatchObject({
      shortDescription: 'Web studio',
      logo: 'https://cdn.example/logo.png',
      type: 'vendor-store',
    })

    expect(
      entityDirectoryFields({
        name: 'WOW',
        description: 'Vendor blurb',
        storeLogo: 'https://cdn.example/store.png',
      }),
    ).toMatchObject({
      shortDescription: 'Vendor blurb',
      logo: 'https://cdn.example/store.png',
    })

    expect(
      entityDirectoryFields({
        logo: '',
        storeLogo: 'https://cdn.example/store.png',
      }).logo,
    ).toBe('')
  })

  it('uses the 1200×630 derivative when the gallery item has one', () => {
    expect(
      entityDirectoryFields({
        gallery: [
          {
            description: 'Cover',
            url: 'https://cdn.example/original.jpg',
            derivatives: { og: 'https://cdn.example/og-1200x630.webp' },
          },
        ],
      }).cover,
    ).toBe('https://cdn.example/og-1200x630.webp')

    expect(
      entityDirectoryFields({
        gallery: [
          {
            description: 'Cover',
            url: 'https://cdn.example/original.jpg',
            derivatives: { og: 'https://cdn.example/og-1200x630.webp' },
          },
        ],
      }).coverOriginal,
    ).toBe('https://cdn.example/original.jpg')
  })

  it('distinguishes an omitted gallery from a cleared one and keeps the chosen cover first', () => {
    expect(parseEntityGalleryField(null, null)).toBeUndefined()
    expect(parseEntityGalleryField('', '')).toEqual([])

    const previous = [
      { description: 'Studio', url: 'https://cdn.example/a.jpg' },
      { description: 'Team', url: 'https://cdn.example/b.jpg' },
    ]
    const json = JSON.stringify({
      items: [
        { originalUrl: 'https://cdn.example/a.jpg', enabled: true, isPrimary: false },
        { originalUrl: 'https://cdn.example/b.jpg', enabled: true, isPrimary: true },
      ],
    })
    expect(parseEntityGalleryField('', json, previous)).toEqual([
      { description: 'Team', url: 'https://cdn.example/b.jpg' },
      { description: 'Studio', url: 'https://cdn.example/a.jpg' },
    ])
  })

  it('treats an empty logo field as removal and ignores a missing field', () => {
    expect(parseEntityLogoField(null)).toBeUndefined()
    expect(parseEntityLogoField('')).toBe('')
    expect(parseEntityLogoField('https://cdn.example/logo.png')).toBe('https://cdn.example/logo.png')
  })

  it('preserves vendor-store unless the owner picks a catalog type', () => {
    expect(submittedEntityType('vendor-store', 'other')).toBe('vendor-store')
    expect(submittedEntityType('vendor-store', 'technologySoftware')).toBe('technologySoftware')
    expect(submittedEntityType('softwareDevelopment', 'technologySoftware')).toBe('technologySoftware')
  })

  it('allows a vendor record with no location to save, and rejects clearing a stored location', () => {
    expect(submittedEntityLocation('', '  ')).toEqual({ value: '', missing: false })
    expect(submittedEntityLocation('Cherkasy', '')).toEqual({ value: 'Cherkasy', missing: true })
    expect(submittedEntityLocation('Cherkasy', ' Kyiv ')).toEqual({ value: 'Kyiv', missing: false })
  })
})
