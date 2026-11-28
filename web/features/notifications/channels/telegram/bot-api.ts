/**
 * Minimal Telegram Bot API client for notification channels.
 * Token: TELEGRAM_MINI_APP_BOT_TOKEN, falling back to ADMIN_BOT_TOKEN (the clone bot).
 * Never logs the token or the request URL.
 */
export const TELEGRAM_API_BASE = 'https://api.telegram.org'

export type TelegramSendOptions = {
  parse_mode?: 'HTML'
  reply_markup?: unknown
  disable_web_page_preview?: boolean
}

/**
 * Flat result (the repo compiles without strict narrowing). On failure `code` is the Bot API
 * `error_code` (or HTTP status when the body is not JSON), 0 for network errors, and
 * `retryAfter` carries `parameters.retry_after` seconds on 429.
 */
export type TelegramSendResult = {
  ok: boolean
  messageId?: number
  code?: number
  description?: string
  retryAfter?: number
}

export type TelegramFetch = (
  url: string,
  init: { method: 'POST'; headers: Record<string, string>; body: string },
) => Promise<{ status: number; json: () => Promise<unknown> }>

/** Bot token for buyer notifications. Empty string when the clone has no bot. */
export function getNotificationBotToken(env: Record<string, string | undefined> = process.env): string {
  return env.TELEGRAM_MINI_APP_BOT_TOKEN?.trim() || env.ADMIN_BOT_TOKEN?.trim() || ''
}

export async function telegramSendMessage(
  token: string,
  chatId: string,
  text: string,
  options: TelegramSendOptions = {},
  fetchImpl: TelegramFetch = fetch as unknown as TelegramFetch,
): Promise<TelegramSendResult> {
  try {
    const res = await fetchImpl(`${TELEGRAM_API_BASE}/bot${token}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        chat_id: chatId,
        text,
        parse_mode: options.parse_mode ?? 'HTML',
        disable_web_page_preview: options.disable_web_page_preview ?? true,
        ...(options.reply_markup ? { reply_markup: options.reply_markup } : {}),
      }),
    })
    const body = (await res.json().catch(() => null)) as {
      ok?: boolean
      result?: { message_id?: number }
      error_code?: number
      description?: string
      parameters?: { retry_after?: number }
    } | null
    if (body?.ok) return { ok: true, messageId: body.result?.message_id }
    return {
      ok: false,
      code: typeof body?.error_code === 'number' ? body.error_code : res.status,
      description: typeof body?.description === 'string' ? body.description : `HTTP ${res.status}`,
      ...(typeof body?.parameters?.retry_after === 'number' ? { retryAfter: body.parameters.retry_after } : {}),
    }
  } catch (error) {
    return { ok: false, code: 0, description: error instanceof Error ? error.message : 'network error' }
  }
}

/** 403: the user blocked the bot or never started it. Never retry; mark unreachable. */
export function isTelegramUnreachable(result: TelegramSendResult): boolean {
  return !result.ok && result.code === 403
}

/** 429, 5xx and network errors are retryable; other 4xx (bad request, bad markup) are not. */
export function isTelegramRetryable(result: TelegramSendResult): boolean {
  if (result.ok) return false
  const code = result.code ?? 0
  return code === 429 || code === 0 || code >= 500
}
