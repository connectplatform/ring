/**
 * Promise wrappers for Telegram CloudStorage (Bot API 6.9+).
 * Every call resolves (never throws): null / false outside Telegram, on old clients, or on error.
 * Keys: 1-128 chars [A-Za-z0-9_-]. Values: up to 4096 chars.
 */
import { getTelegramWebApp, isInsideTelegramMiniApp, telegramSupports, type TelegramWebAppKit } from './telegram-web-app'

const KEY_RE = /^[A-Za-z0-9_-]{1,128}$/
export const TELEGRAM_CLOUD_STORAGE_MAX_VALUE = 4096

function storage(tg: TelegramWebAppKit | null) {
  if (!isInsideTelegramMiniApp(tg) || !telegramSupports(tg, '6.9')) return null
  return tg?.CloudStorage ?? null
}

export function isTelegramCloudStorageAvailable(tg: TelegramWebAppKit | null = getTelegramWebApp()): boolean {
  return storage(tg) !== null
}

export function cloudStorageGet(key: string, tg: TelegramWebAppKit | null = getTelegramWebApp()): Promise<string | null> {
  const cs = storage(tg)
  if (!cs || !KEY_RE.test(key)) return Promise.resolve(null)
  return new Promise((resolve) => {
    try {
      cs.getItem(key, (error, value) => resolve(error ? null : typeof value === 'string' && value ? value : null))
    } catch {
      resolve(null)
    }
  })
}

export function cloudStorageSet(key: string, value: string, tg: TelegramWebAppKit | null = getTelegramWebApp()): Promise<boolean> {
  const cs = storage(tg)
  if (!cs || !KEY_RE.test(key) || value.length > TELEGRAM_CLOUD_STORAGE_MAX_VALUE) return Promise.resolve(false)
  return new Promise((resolve) => {
    try {
      cs.setItem(key, value, (error, stored) => resolve(!error && stored !== false))
    } catch {
      resolve(false)
    }
  })
}

export function cloudStorageRemove(key: string, tg: TelegramWebAppKit | null = getTelegramWebApp()): Promise<boolean> {
  const cs = storage(tg)
  if (!cs || !KEY_RE.test(key)) return Promise.resolve(false)
  return new Promise((resolve) => {
    try {
      cs.removeItem(key, (error, removed) => resolve(!error && removed !== false))
    } catch {
      resolve(false)
    }
  })
}
