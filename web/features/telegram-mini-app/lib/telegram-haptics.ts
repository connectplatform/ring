/** Optional HapticFeedback (Bot API 6.1+). No-op outside Telegram or on old clients. */
import { getTelegramWebApp, isInsideTelegramMiniApp, telegramSupports } from './telegram-web-app'

function haptics() {
  const tg = getTelegramWebApp()
  if (!isInsideTelegramMiniApp(tg) || !telegramSupports(tg, '6.1')) return null
  return tg?.HapticFeedback ?? null
}

export function hapticImpact(style: 'light' | 'medium' | 'heavy' | 'rigid' | 'soft' = 'light'): void {
  try {
    haptics()?.impactOccurred(style)
  } catch {
    /* ignore */
  }
}

export function hapticNotify(type: 'error' | 'success' | 'warning'): void {
  try {
    haptics()?.notificationOccurred(type)
  } catch {
    /* ignore */
  }
}

export function hapticSelection(): void {
  try {
    haptics()?.selectionChanged()
  } catch {
    /* ignore */
  }
}
