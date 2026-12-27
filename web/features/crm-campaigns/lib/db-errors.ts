/**
 * Pure Postgres error helper (no auth/server-only imports so repositories & tests stay decoupled).
 */
export function isMissingTableError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false
  const e = err as { code?: unknown; message?: unknown; cause?: unknown }
  if (e.code === '42P01') return true
  if (typeof e.message === 'string' && /42P01|relation .* does not exist/i.test(e.message)) {
    return true
  }
  if (e.cause && e.cause !== err) return isMissingTableError(e.cause)
  return false
}
