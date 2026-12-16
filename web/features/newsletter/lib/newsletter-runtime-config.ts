import 'server-only'
import { getSystemConfigSnapshot } from '@/lib/ring-config-core'
import { resolveNewsletterConfig, type ResolvedNewsletterConfig } from './newsletter-config'

/** Current clone newsletter config (default off). */
export function getNewsletterConfig(): ResolvedNewsletterConfig {
  try {
    return resolveNewsletterConfig(getSystemConfigSnapshot().newsletter)
  } catch {
    return resolveNewsletterConfig(null)
  }
}

export function isNewsletterEnabled(): boolean {
  return getNewsletterConfig().enabled
}
