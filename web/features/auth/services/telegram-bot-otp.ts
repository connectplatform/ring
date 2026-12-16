/**
 * Linked-account Telegram Bot OTP.
 *
 * Bot API cannot deliver a code to an arbitrary E.164 (that is Telegram Gateway).
 * When the phone already belongs to a member whose communication.telegramId is set,
 * send a self-issued 6-digit code with the existing login/admin bot token.
 * Private chat_id equals the Telegram user id, and only after the member has started the bot.
 *
 * Token order matches Login Widget / admin bot (not AUTH_TELEGRAM_ID — that is an OIDC client id).
 * @see https://core.telegram.org/bots/api#sendmessage
 */
import 'server-only'

import { randomUUID } from 'node:crypto'
import { generateOTP } from '@/lib/auth/email-tokens'
import { getTelegramLoginBotToken } from '@/lib/auth/telegram-oidc'
import { findUserByPhone } from '@/features/auth/services/ensure-phone-auth-user'
import { logger } from '@/lib/logger'

export function getTelegramBotOtpToken(): string {
  return (
    getTelegramLoginBotToken() ||
    process.env.TELEGRAM_BOT_TOKEN?.trim() ||
    process.env.TELEGRAM_MINI_APP_BOT_TOKEN?.trim() ||
    ''
  )
}

export function isTelegramBotOtpConfigured(): boolean {
  return Boolean(getTelegramBotOtpToken())
}

function telegramUserIdOf(user: Record<string, unknown> | null): string | null {
  if (!user) return null
  const comm = user.communication
  if (comm && typeof comm === 'object') {
    const id = String((comm as { telegramId?: unknown }).telegramId ?? '').trim()
    if (/^\d{3,}$/.test(id)) return id
  }
  const top = String(user.telegramId ?? '').trim()
  if (/^\d{3,}$/.test(top)) return top
  return null
}

/**
 * Send a 6-digit password into the linked Telegram chat. Never log rawCode.
 */
export async function sendPhoneOtpViaLinkedBot(phoneE164: string): Promise<
  | { ok: true; requestId: string; rawCode: string; provider: 'telegram_bot' }
  | { ok: false; error: string; fallbackNeeded: boolean }
> {
  const token = getTelegramBotOtpToken()
  if (!token) {
    return { ok: false, error: 'Telegram bot OTP not configured', fallbackNeeded: true }
  }

  const user = await findUserByPhone(phoneE164)
  const chatId = telegramUserIdOf(user as Record<string, unknown> | null)
  if (!chatId) {
    return {
      ok: false,
      error: 'No linked Telegram account for this phone',
      fallbackNeeded: true,
    }
  }

  const rawCode = generateOTP()
  try {
    const res = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      cache: 'no-store',
      body: JSON.stringify({
        chat_id: chatId,
        text: `Your sign-in code is ${rawCode}. It expires in 3 minutes. If you did not request it, ignore this message.`,
        disable_web_page_preview: true,
        protect_content: true,
      }),
    })
    const json = (await res.json().catch(() => null)) as {
      ok?: boolean
      description?: string
      error_code?: number
    } | null

    if (!res.ok || json?.ok === false) {
      const code = json?.error_code
      logger.warn('TelegramBotOtp: send failed', { code, description: json?.description })
      const blocked = code === 403 || code === 400
      return {
        ok: false,
        error: blocked
          ? 'Open the login bot in Telegram once, then request the code again.'
          : 'Could not deliver the code in Telegram.',
        fallbackNeeded: true,
      }
    }

    return {
      ok: true,
      requestId: `tgbot_${randomUUID()}`,
      rawCode,
      provider: 'telegram_bot',
    }
  } catch (error) {
    logger.error('TelegramBotOtp: request failed', {
      error: error instanceof Error ? error.message : String(error),
    })
    return {
      ok: false,
      error: 'Could not deliver the code in Telegram.',
      fallbackNeeded: true,
    }
  }
}
