/**
 * External links from the Mini App: `Telegram.WebApp.openLink` inside Telegram
 * (opens the system browser), `window.location` fallback elsewhere.
 * t.me links use `openTelegramLink` so Telegram handles them in-app.
 */
import { getTelegramWebApp, isInsideTelegramMiniApp, type TelegramWebAppKit } from './telegram-web-app'

function isHttpUrl(url: string): boolean {
  return /^https?:\/\//i.test(url)
}

function isTelegramUrl(url: string): boolean {
  return /^https:\/\/t\.me\//i.test(url)
}

export type OpenExternalOptions = {
  tryInstantView?: boolean
  /** Fallback outside Telegram: `assign` (default) or `blank` (new tab). */
  fallback?: 'assign' | 'blank'
}

/** Returns how the link was opened, for tests and analytics. */
export function openExternal(
  url: string,
  options: OpenExternalOptions = {},
  tg: TelegramWebAppKit | null = getTelegramWebApp(),
): 'telegram-link' | 'open-link' | 'window' | 'rejected' {
  if (!isHttpUrl(url)) return 'rejected'
  if (isInsideTelegramMiniApp(tg)) {
    if (isTelegramUrl(url) && typeof tg?.openTelegramLink === 'function') {
      tg.openTelegramLink(url)
      return 'telegram-link'
    }
    if (typeof tg?.openLink === 'function') {
      tg.openLink(url, options.tryInstantView ? { try_instant_view: true } : undefined)
      return 'open-link'
    }
  }
  if (typeof window === 'undefined') return 'rejected'
  if (options.fallback === 'blank') {
    window.open(url, '_blank', 'noopener,noreferrer')
  } else {
    window.location.assign(url)
  }
  return 'window'
}
