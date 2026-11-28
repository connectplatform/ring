/**
 * Typed access to `window.Telegram.WebApp` for the L1 Mini App kit.
 * Routing and UI only: never authorize from `initDataUnsafe` (server verifies `initData`).
 * Truth lens: telegram_bot_api_specialist, telegram_client_ui_accessibility_specialist.
 */

export type TelegramBottomButton = {
  text?: string
  isVisible?: boolean
  isActive?: boolean
  isProgressVisible?: boolean
  setText: (text: string) => void
  show: () => void
  hide: () => void
  enable: () => void
  disable: () => void
  showProgress: (leaveActive?: boolean) => void
  hideProgress: () => void
  onClick: (cb: () => void) => void
  offClick: (cb: () => void) => void
  setParams?: (params: {
    text?: string
    color?: string
    text_color?: string
    is_active?: boolean
    is_visible?: boolean
  }) => void
}

export type TelegramBackButtonApi = {
  isVisible?: boolean
  show: () => void
  hide: () => void
  onClick: (cb: () => void) => void
  offClick: (cb: () => void) => void
}

export type TelegramHapticFeedbackApi = {
  impactOccurred: (style: 'light' | 'medium' | 'heavy' | 'rigid' | 'soft') => void
  notificationOccurred: (type: 'error' | 'success' | 'warning') => void
  selectionChanged: () => void
}

export type TelegramWebAppKit = {
  initData?: string
  initDataUnsafe?: {
    start_param?: string
    user?: { id?: number; language_code?: string; first_name?: string }
  }
  version?: string
  platform?: string
  isVersionAtLeast?: (version: string) => boolean
  ready?: () => void
  expand?: () => void
  MainButton?: TelegramBottomButton
  BackButton?: TelegramBackButtonApi
  HapticFeedback?: TelegramHapticFeedbackApi
  openLink?: (url: string, options?: { try_instant_view?: boolean }) => void
  openTelegramLink?: (url: string) => void
}

/** `Telegram.WebApp` when the script is loaded, else null (SSR, plain browser without script). */
export function getTelegramWebApp(): TelegramWebAppKit | null {
  if (typeof window === 'undefined') return null
  return (
    (window as unknown as { Telegram?: { WebApp?: TelegramWebAppKit } }).Telegram?.WebApp ?? null
  )
}

/**
 * True when the WebApp object belongs to a real Mini App session (non-empty initData).
 * telegram-web-app.js defines `Telegram.WebApp` in ordinary browser tabs too.
 */
export function isInsideTelegramMiniApp(tg: TelegramWebAppKit | null = getTelegramWebApp()): boolean {
  return Boolean(tg && typeof tg.initData === 'string' && tg.initData.length > 0)
}

/** Version gate. Missing `isVersionAtLeast` (very old clients) counts as not supported. */
export function telegramSupports(tg: TelegramWebAppKit | null, version: string): boolean {
  if (!tg || typeof tg.isVersionAtLeast !== 'function') return false
  try {
    return tg.isVersionAtLeast(version)
  } catch {
    return false
  }
}

export const TELEGRAM_WEB_APP_SCRIPT_SRC = 'https://telegram.org/js/telegram-web-app.js'
