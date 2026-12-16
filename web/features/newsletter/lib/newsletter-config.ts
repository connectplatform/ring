/**
 * Pure resolver for ring-config newsletter (no server imports; unit-testable).
 */
import type { NewsletterConfig } from '@/lib/ring-config-types'

export interface ResolvedNewsletterConfig {
  enabled: boolean
  senderChannelId: string
  excludedChannelIds: string[]
  defaultListSlug: string
  weeklyDigest: {
    enabled: boolean
    cronUtc: string
    maxArticles: number
    autoSend: boolean
    lookbackDays: number
    listSlug: string
  }
  telegram: { enabled: boolean }
  throttle: { emailsPerSecond: number; batchSize: number }
}

export const DEFAULT_WEEKLY_DIGEST_CRON_UTC = '0 8 * * 1'

function posInt(v: unknown, d: number, max: number): number {
  const n = typeof v === 'number' ? Math.floor(v) : NaN
  return Number.isFinite(n) && n > 0 ? Math.min(n, max) : d
}

export function resolveNewsletterConfig(raw?: NewsletterConfig | null): ResolvedNewsletterConfig {
  const c = raw ?? {}
  const wd = c.weeklyDigest ?? {}
  return {
    enabled: c.enabled === true,
    senderChannelId: (c.senderChannelId || 'primary').trim(),
    excludedChannelIds: Array.isArray(c.excludedChannelIds)
      ? c.excludedChannelIds.map((s) => String(s).trim()).filter(Boolean)
      : [],
    defaultListSlug: (c.defaultListSlug || 'weekly-news').trim(),
    weeklyDigest: {
      enabled: wd.enabled === true,
      cronUtc: wd.cronUtc || DEFAULT_WEEKLY_DIGEST_CRON_UTC,
      maxArticles: posInt(wd.maxArticles, 8, 50),
      autoSend: wd.autoSend === true,
      lookbackDays: posInt(wd.lookbackDays, 7, 31),
      listSlug: (wd.listSlug || 'weekly-news').trim(),
    },
    telegram: { enabled: c.telegram?.enabled === true },
    throttle: {
      emailsPerSecond: posInt(c.throttle?.emailsPerSecond, 5, 50),
      batchSize: posInt(c.throttle?.batchSize, 200, 2000),
    },
  }
}
