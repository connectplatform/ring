import 'server-only'

import fs from 'fs'
import type { MetadataRoute } from 'next'
import { DEFAULT_LOCALE, isValidLocale, type Locale } from '@/lib/locale-config'
import { withLocalePath } from '@/lib/hreflang'
import { getEnabledLocales, getSiteBaseUrl } from '@/lib/ring-config-core'
import { getDocsLocaleRoot, joinDocsFsPath } from '@/lib/docs/docs-path'
import { buildDocsLinkPath, slugFromDocRelativePath } from '@/lib/docs/docs-path-url'
import { db, initializeDatabase } from '@/lib/database'
import { UserRolesArray } from '@/features/auth/user-role'
import { ProductStatus } from '@/constants/store'
import { buildNewsVisibilityFilters } from '@/features/news/lib/news-visibility-filter'
import { mapNewsDocument } from '@/lib/news/map-news-document'

/** Per-collection cap so a large catalog cannot unbounded-grow sitemap.xml. */
export const SITEMAP_URL_CAP = 1000
const DB_TIMEOUT_MS = 4000

const STATIC_PATHS: Array<{
  path: string
  changeFrequency: NonNullable<MetadataRoute.Sitemap[number]['changeFrequency']>
  priority: number
}> = [
  { path: '/', changeFrequency: 'daily', priority: 1 },
  { path: '/intro', changeFrequency: 'monthly', priority: 0.7 },
  { path: '/about', changeFrequency: 'monthly', priority: 0.7 },
  { path: '/about-publisher', changeFrequency: 'monthly', priority: 0.5 },
  { path: '/contact', changeFrequency: 'monthly', priority: 0.6 },
  { path: '/docs', changeFrequency: 'weekly', priority: 0.8 },
  { path: '/store', changeFrequency: 'daily', priority: 0.8 },
  { path: '/news', changeFrequency: 'daily', priority: 0.8 },
  { path: '/opportunities', changeFrequency: 'daily', priority: 0.9 },
  { path: '/entities', changeFrequency: 'daily', priority: 0.9 },
  { path: '/membership', changeFrequency: 'monthly', priority: 0.5 },
  { path: '/privacy', changeFrequency: 'yearly', priority: 0.3 },
  { path: '/terms', changeFrequency: 'yearly', priority: 0.3 },
  { path: '/support', changeFrequency: 'monthly', priority: 0.4 },
]

function sitemapLocales(): Locale[] {
  const enabled = getEnabledLocales().filter((locale): locale is Locale => isValidLocale(locale))
  return enabled.length > 0 ? enabled : [DEFAULT_LOCALE]
}

function absoluteUrl(locale: Locale, path: string): string {
  return `${getSiteBaseUrl()}${withLocalePath(locale, path)}`
}

function entry(
  locale: Locale,
  path: string,
  changeFrequency: NonNullable<MetadataRoute.Sitemap[number]['changeFrequency']>,
  priority: number,
  lastModified?: Date,
): MetadataRoute.Sitemap[number] {
  return {
    url: absoluteUrl(locale, path),
    lastModified: lastModified ?? new Date(),
    changeFrequency,
    priority,
  }
}

async function withTimeout<T>(promise: Promise<T>, fallback: T): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined
  try {
    return await Promise.race([
      promise,
      new Promise<T>((resolve) => {
        timer = setTimeout(() => resolve(fallback), DB_TIMEOUT_MS)
      }),
    ])
  } catch {
    return fallback
  } finally {
    if (timer) clearTimeout(timer)
  }
}

function scanLocaleDocs(locale: string): string[] {
  const root = getDocsLocaleRoot(locale)
  if (!fs.existsSync(root)) return []
  const paths: string[] = []

  const walk = (dir: string, relative: string[] = []) => {
    for (const item of fs.readdirSync(dir)) {
      const full = joinDocsFsPath(dir, item)
      const stat = fs.statSync(full)
      if (stat.isDirectory()) {
        const indexPath = joinDocsFsPath(full, 'index.mdx')
        if (fs.existsSync(indexPath)) {
          paths.push(buildDocsLinkPath([...relative, item]))
        }
        walk(full, [...relative, item])
      } else if (item.endsWith('.mdx') && item !== 'index.mdx') {
        paths.push(buildDocsLinkPath(slugFromDocRelativePath([...relative, item].join('/'))))
      }
    }
  }

  if (fs.existsSync(joinDocsFsPath(root, 'index.mdx'))) {
    paths.push('/docs')
  }
  walk(root)
  return [...new Set(paths)]
}

async function newsEntries(locales: Locale[]): Promise<MetadataRoute.Sitemap> {
  const result = await db().queryDocs({
    collection: 'news',
    filters: [
      { field: 'status', operator: '==', value: 'published' },
      ...buildNewsVisibilityFilters(UserRolesArray.visitor),
    ],
    orderBy: [{ field: 'publishedAt', direction: 'desc' }],
    pagination: { limit: SITEMAP_URL_CAP },
  })
  if (!result.success) return []
  const rows = result.data ?? []
  const out: MetadataRoute.Sitemap = []
  for (const row of rows) {
    const article = mapNewsDocument(row)
    const slug = (article.slug || article.id || '').trim()
    if (!slug) continue
    const published = article.publishedAt ? new Date(String(article.publishedAt)) : undefined
    for (const locale of locales) {
      out.push(
        entry(
          locale,
          `/news/${slug}`,
          'weekly',
          0.6,
          published && !Number.isNaN(published.getTime()) ? published : undefined,
        ),
      )
    }
  }
  return out
}

async function entityEntries(locales: Locale[]): Promise<MetadataRoute.Sitemap> {
  const { getEntitiesForRole } = await import('@/features/entities/services/get-entities')
  const result = await getEntitiesForRole({
    userRole: UserRolesArray.visitor,
    limit: SITEMAP_URL_CAP,
  })
  const out: MetadataRoute.Sitemap = []
  for (const entity of result.entities) {
    if (!entity.id || entity.isConfidential) continue
    for (const locale of locales) {
      out.push(entry(locale, `/entities/${entity.id}`, 'weekly', 0.6))
    }
  }
  return out
}

async function opportunityEntries(locales: Locale[]): Promise<MetadataRoute.Sitemap> {
  const { getOpportunitiesForRole } = await import('@/features/opportunities/services/get-opportunities')
  const result = await getOpportunitiesForRole({
    userRole: UserRolesArray.visitor,
    limit: SITEMAP_URL_CAP,
  })
  const out: MetadataRoute.Sitemap = []
  for (const opportunity of result.opportunities) {
    if (!opportunity.id || opportunity.isConfidential) continue
    for (const locale of locales) {
      out.push(entry(locale, `/opportunities/${opportunity.id}`, 'weekly', 0.6))
    }
  }
  return out
}

async function productEntries(locales: Locale[]): Promise<MetadataRoute.Sitemap> {
  const { getCachedProductCatalog } = await import('@/features/store/config')
  const products = await getCachedProductCatalog()
  const active = products
    .filter((product) => !product.status || product.status === ProductStatus.ACTIVE)
    .slice(0, SITEMAP_URL_CAP)
  const out: MetadataRoute.Sitemap = []
  for (const product of active) {
    if (!product.id) continue
    for (const locale of locales) {
      out.push(entry(locale, `/store/${product.id}`, 'weekly', 0.5))
    }
  }
  return out
}

export async function buildSitemapEntries(): Promise<MetadataRoute.Sitemap> {
  const locales = sitemapLocales()
  const entries: MetadataRoute.Sitemap = []

  for (const locale of locales) {
    for (const item of STATIC_PATHS) {
      entries.push(entry(locale, item.path, item.changeFrequency, item.priority))
    }
    for (const docsPath of scanLocaleDocs(locale)) {
      if (docsPath === '/docs') continue
      entries.push(entry(locale, docsPath, 'weekly', 0.5))
    }
  }

  await initializeDatabase()
  const [news, entities, opportunities, products] = await Promise.all([
    withTimeout(newsEntries(locales), []),
    withTimeout(entityEntries(locales), []),
    withTimeout(opportunityEntries(locales), []),
    withTimeout(productEntries(locales), []),
  ])

  return [...entries, ...news, ...entities, ...opportunities, ...products]
}
