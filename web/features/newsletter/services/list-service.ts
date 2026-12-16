import type { NewsletterList } from '../types'
import type { NewsletterStore } from './newsletter-store'

export const DEFAULT_LISTS: Array<Omit<NewsletterList, 'createdAt' | 'updatedAt'>> = [
  {
    id: 'weekly-news',
    slug: 'weekly-news',
    name: 'Weekly news digest',
    kind: 'weekly_news',
    channels: ['email', 'telegram'],
    defaultLocale: 'en',
    isDefault: true,
    enabled: true,
  },
  {
    id: 'monthly',
    slug: 'monthly',
    name: 'Monthly newsletter',
    kind: 'monthly',
    channels: ['email'],
    defaultLocale: 'en',
    isDefault: false,
    enabled: true,
  },
]

/** Insert-if-missing (migration 061 seeds too; this covers fresh test stores). */
export async function ensureDefaultLists(store: NewsletterStore, now = new Date()): Promise<NewsletterList[]> {
  for (const l of DEFAULT_LISTS) {
    if (!(await store.getList(l.id))) {
      await store.saveList({ ...l, createdAt: now.toISOString(), updatedAt: now.toISOString() })
    }
  }
  return store.listLists()
}

export function slugifyList(input: string): string {
  return String(input || '')
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64)
}

/** Lists are keyed by slug (id === slug). */
export async function getListBySlug(store: NewsletterStore, slug: string): Promise<NewsletterList | null> {
  const s = slugifyList(slug)
  return s ? store.getList(s) : null
}

export async function upsertList(
  store: NewsletterStore,
  input: Partial<NewsletterList> & { slug: string; name: string },
  now = new Date(),
): Promise<NewsletterList> {
  const slug = slugifyList(input.slug)
  if (!slug) throw new Error('invalid list slug')
  const existing = await store.getList(slug)
  const list: NewsletterList = {
    id: slug,
    slug,
    name: String(input.name).slice(0, 120),
    kind: input.kind ?? existing?.kind ?? 'custom',
    channels: (input.channels ?? existing?.channels ?? ['email']).filter((c) => c === 'email' || c === 'telegram'),
    senderChannelId: input.senderChannelId ?? existing?.senderChannelId ?? null,
    defaultLocale: input.defaultLocale ?? existing?.defaultLocale ?? 'en',
    isDefault: input.isDefault ?? existing?.isDefault ?? false,
    enabled: input.enabled ?? existing?.enabled ?? true,
    createdAt: existing?.createdAt ?? now.toISOString(),
    updatedAt: now.toISOString(),
  }
  return store.saveList(list)
}
