import 'server-only'
/**
 * Session-free published news query for cron digests. Does NOT use React-cached getNewsArticles
 * (it calls auth() and applies the visitor ladder) nor the RSS route (hardcoded host).
 */
import { db } from '@/lib/database'
import { selectDigestArticles, toTime, type DigestArticle } from '../lib/digest-template'

export async function getPublishedNewsSince(opts: {
  since: Date
  until?: Date
  locale: string
  limit: number
}): Promise<DigestArticle[]> {
  const res = await db().queryDocs<Record<string, unknown>>({
    collection: 'news',
    filters: [
      { field: 'status', operator: '==', value: 'published' },
      { field: 'visibility', operator: '==', value: 'public' },
    ],
    orderBy: [{ field: 'publishedAt', direction: 'desc' }],
    pagination: { limit: 300 },
  })
  if (!res.success) throw res.error ?? new Error('news query failed')
  const rows: DigestArticle[] = (res.data ?? []).map((row) => {
    const d = ((row as { data?: Record<string, unknown> }).data ?? row) as Record<string, unknown>
    const t = toTime(d.publishedAt)
    return {
      id: String(row.id),
      title: String(d.title ?? ''),
      excerpt: typeof d.excerpt === 'string' ? d.excerpt : null,
      slug: String(d.slug ?? ''),
      locale: typeof d.locale === 'string' ? d.locale : null,
      translationGroupId: typeof d.translationGroupId === 'string' ? d.translationGroupId : null,
      category: typeof d.category === 'string' ? d.category : null,
      publishedAt: t ? new Date(t).toISOString() : '',
    }
  })
  return selectDigestArticles(rows, opts)
}
