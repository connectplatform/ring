import type { MetadataRoute } from 'next'
import { connection } from 'next/server'
import { buildSitemapEntries } from '@/lib/seo/build-sitemap'

/**
 * Real /sitemap.xml for crawlers. robots.txt already advertises this URL.
 * cacheComponents forbids `export const dynamic`; connection() opts into request time
 * so DB-backed public URLs can be listed. Static marketing URLs still emit if DB is down.
 */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  await connection()
  return buildSitemapEntries()
}
