import type { WikiPage } from '@/features/wiki/types'

const BLOCKED_TAGS = new Set(['internal', 'secret', 'admin-only', 'order-lab-secrets'])

/** Published visitor/public wiki pages only. Schema and internal tags stay hidden. */
export function isVisitorSafeWikiPage(
  page: Pick<WikiPage, 'kind' | 'frontmatter' | 'slug'>,
): boolean {
  const status = page.frontmatter.status ?? 'published'
  if (status !== 'published') return false
  if (page.kind === 'schema' || page.slug === '_schema') return false
  const tags = (page.frontmatter.tags || []).map((tag) => tag.toLowerCase())
  if (tags.some((tag) => BLOCKED_TAGS.has(tag))) return false
  return tags.includes('visitor') || tags.includes('public')
}
