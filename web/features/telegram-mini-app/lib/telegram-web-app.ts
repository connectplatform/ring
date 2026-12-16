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
    has_shine_effect?: boolean
    position?: TelegramSecondaryButtonPosition
  }) => void
}

/** Bot API 7.10+ SecondaryButton placement relative to the MainButton. */
export type TelegramSecondaryButtonPosition = 'left' | 'right' | 'top' | 'bottom'

/** Bot API 7.10+. Same surface as MainButton plus `position`. */
export type TelegramSecondaryButton = TelegramBottomButton & {
  position?: TelegramSecondaryButtonPosition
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

/** Bot API 6.9+ per-user cloud key/value storage (callback style). */
export type TelegramCloudStorageApi = {
  setItem: (key: string, value: string, cb?: (error: string | null, stored?: boolean) => void) => void
  getItem: (key: string, cb: (error: string | null, value?: string) => void) => void
  getItems?: (keys: string[], cb: (error: string | null, values?: Record<string, string>) => void) => void
  removeItem: (key: string, cb?: (error: string | null, removed?: boolean) => void) => void
  removeItems?: (keys: string[], cb?: (error: string | null, removed?: boolean) => void) => void
  getKeys?: (cb: (error: string | null, keys?: string[]) => void) => void
}

export type TelegramLocationData = {
  latitude: number
  longitude: number
  altitude?: number | null
  course?: number | null
  speed?: number | null
  horizontal_accuracy?: number | null
  vertical_accuracy?: number | null
  course_accuracy?: number | null
  speed_accuracy?: number | null
}

/** Bot API 8.0+ LocationManager. */
export type TelegramLocationManagerApi = {
  isInited?: boolean
  isLocationAvailable?: boolean
  isAccessRequested?: boolean
  isAccessGranted?: boolean
  init: (cb?: () => void) => void
  getLocation: (cb: (data: TelegramLocationData | null) => void) => void
  openSettings?: () => void
}

/** Bot API 8.0+ device and content safe-area insets in CSS px. */
export type TelegramSafeAreaInsetValue = {
  top: number
  bottom: number
  left: number
  right: number
}

export type TelegramWebAppUserUnsafe = {
  id?: number
  language_code?: string
  first_name?: string
  last_name?: string
  username?: string
  allows_write_to_pm?: boolean
}

export type TelegramWebAppKit = {
  initData?: string
  initDataUnsafe?: {
    start_param?: string
    user?: TelegramWebAppUserUnsafe
  }
  version?: string
  platform?: string
  isVersionAtLeast?: (version: string) => boolean
  ready?: () => void
  expand?: () => void
  MainButton?: TelegramBottomButton
  /** Bot API 7.10+ */
  SecondaryButton?: TelegramSecondaryButton
  BackButton?: TelegramBackButtonApi
  HapticFeedback?: TelegramHapticFeedbackApi
  /** Bot API 6.9+ */
  CloudStorage?: TelegramCloudStorageApi
  /** Bot API 8.0+ */
  LocationManager?: TelegramLocationManagerApi
  /** Bot API 8.0+ */
  safeAreaInset?: TelegramSafeAreaInsetValue
  /** Bot API 8.0+ */
  contentSafeAreaInset?: TelegramSafeAreaInsetValue
  /** Bot API 6.9+: asks the user to let the bot message them. */
  requestWriteAccess?: (cb?: (granted: boolean) => void) => void
  /** Bot API 7.7+ */
  isVerticalSwipesEnabled?: boolean
  /** Bot API 7.7+ */
  disableVerticalSwipes?: () => void
  /** Bot API 7.7+ */
  enableVerticalSwipes?: () => void
  onEvent?: (event: string, cb: (...args: unknown[]) => void) => void
  offEvent?: (event: string, cb: (...args: unknown[]) => void) => void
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

/**
 * UX hint only (greeting, input placeholders). Never use for authorization:
 * `initDataUnsafe` is not verified on the client.
 */
export function readTelegramUnsafeUser(
  tg: TelegramWebAppKit | null = getTelegramWebApp(),
): TelegramWebAppUserUnsafe | null {
  if (!isInsideTelegramMiniApp(tg)) return null
  return tg?.initDataUnsafe?.user ?? null
}

export const TELEGRAM_WEB_APP_SCRIPT_SRC = 'https://telegram.org/js/telegram-web-app.js'
