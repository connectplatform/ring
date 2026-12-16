/**
 * Bot API 6.9+ requestWriteAccess as a promise. Resolves:
 * - 'granted' when the user allows the bot to message them (or already allowed),
 * - 'denied' when they decline,
 * - 'unsupported' outside Telegram or on old clients (caller shows a web fallback).
 */
import { getTelegramWebApp, isInsideTelegramMiniApp, telegramSupports, type TelegramWebAppKit } from './telegram-web-app'

export type TelegramWriteAccessResult = 'granted' | 'denied' | 'unsupported'

export function requestTelegramWriteAccess(
  tg: TelegramWebAppKit | null = getTelegramWebApp(),
): Promise<TelegramWriteAccessResult> {
  if (!isInsideTelegramMiniApp(tg) || !telegramSupports(tg, '6.9') || typeof tg?.requestWriteAccess !== 'function') {
    return Promise.resolve('unsupported')
  }
  if (tg.initDataUnsafe?.user?.allows_write_to_pm === true) return Promise.resolve('granted')
  return new Promise((resolve) => {
    try {
      tg.requestWriteAccess?.((granted) => resolve(granted ? 'granted' : 'denied'))
    } catch {
      resolve('unsupported')
    }
  })
}
