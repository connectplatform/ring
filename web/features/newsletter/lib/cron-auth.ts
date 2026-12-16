import { timingSafeEqual } from 'crypto'

/**
 * Bearer CRON_SECRET check for newsletter cron routes. Rejects when CRON_SECRET is unset or
 * blank, compares in constant time.
 */
export function isCronAuthorized(authorization: string | null | undefined, secret: string | null | undefined): boolean {
  const s = (secret ?? '').trim()
  if (!s || !authorization) return false
  const given = Buffer.from(authorization, 'utf8')
  const expected = Buffer.from('Bearer ' + s, 'utf8')
  return given.length === expected.length && timingSafeEqual(given, expected)
}
