import { getSystemConfigSnapshot } from '@/lib/ring-config-core'

/**
 * Whether approving a news story should auto-generate AI translations for every other locale.
 *
 * Default is OFF (opt-in): translations are owned by Rosetta, so Layer1 must not fan out
 * LLM translations unless a clone/operator asks for it.
 *
 * Precedence (first defined wins):
 * 1. explicit argument (call site / MCP route body `autoTranslate`)
 * 2. env NEWS_AUTO_TRANSLATE (true|1|yes|on / false|0|no|off)
 * 3. ring-config `features.news.autoTranslate`
 * 4. false
 */
export function isNewsAutoTranslateEnabled(explicit?: boolean): boolean {
  if (typeof explicit === 'boolean') return explicit

  const raw = process.env.NEWS_AUTO_TRANSLATE?.trim().toLowerCase()
  if (raw) {
    if (['true', '1', 'yes', 'on'].includes(raw)) return true
    if (['false', '0', 'no', 'off'].includes(raw)) return false
  }

  const configured = getSystemConfigSnapshot().features?.news?.autoTranslate
  return typeof configured === 'boolean' ? configured : false
}
