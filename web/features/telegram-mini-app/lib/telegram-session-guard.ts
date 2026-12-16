/**
 * Session-mismatch guard for the Mini App boot.
 * A leftover browser session for another account must never survive inside Telegram,
 * and a session that already belongs to this Telegram user must not re-run signIn
 * (saves a credentials round trip and avoids the opening flash on every navigation).
 */

/** Normalizes numeric or string Telegram ids for comparison. Empty for missing values. */
export function normalizeTelegramIdHint(value: unknown): string {
  if (typeof value === 'number' && Number.isFinite(value)) return String(Math.trunc(value))
  if (typeof value === 'string') return value.trim()
  return ''
}

/**
 * True only when both ids are present and equal. Any other combination (no session,
 * session without telegramId, different account, unknown initData user) re-runs signIn,
 * which replaces the session with the verified Telegram user.
 */
export function shouldSkipTelegramMiniAppSignIn(
  sessionTelegramId: unknown,
  initDataUserId: unknown,
): boolean {
  const current = normalizeTelegramIdHint(sessionTelegramId)
  const incoming = normalizeTelegramIdHint(initDataUserId)
  return Boolean(current && incoming && current === incoming)
}
