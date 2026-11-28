'use client'

import { useEffect, useRef, useState } from 'react'
import {
  getTelegramWebApp,
  isInsideTelegramMiniApp,
  telegramSupports,
} from '../lib/telegram-web-app'

export type UseTelegramMainButtonOptions = {
  text: string
  onClick: () => void
  /** Default true. False hides the MainButton for this screen. */
  visible?: boolean
  /** Default true. */
  enabled?: boolean
  /** Shows the native spinner (for example while paying). */
  progress?: boolean
}

/**
 * Generic Telegram MainButton for one screen. No-op outside Telegram.
 * Returns `supported`: when false the caller renders its own web button.
 * Hides on unmount so the next screen starts clean. The click handler is held in a
 * ref so re-renders never stack handlers (onClick/offClick pairs stay balanced).
 */
export function useTelegramMainButton(options: UseTelegramMainButtonOptions): { supported: boolean } {
  const { text, onClick, visible = true, enabled = true, progress = false } = options
  const handlerRef = useRef(onClick)
  handlerRef.current = onClick
  const [supported, setSupported] = useState(false)

  useEffect(() => {
    const tg = getTelegramWebApp()
    const button = tg?.MainButton
    if (!isInsideTelegramMiniApp(tg) || !button || !telegramSupports(tg, '6.0')) {
      setSupported(false)
      return
    }
    setSupported(true)
    const handler = () => handlerRef.current()
    button.onClick(handler)
    return () => {
      try {
        button.offClick(handler)
        button.hideProgress()
        button.hide()
      } catch {
        /* ignore */
      }
    }
  }, [])

  useEffect(() => {
    if (!supported) return
    const button = getTelegramWebApp()?.MainButton
    if (!button) return
    try {
      button.setText(text)
      if (enabled) button.enable()
      else button.disable()
      if (progress) button.showProgress(false)
      else button.hideProgress()
      if (visible) button.show()
      else button.hide()
    } catch {
      /* ignore */
    }
  }, [supported, text, visible, enabled, progress])

  return { supported }
}
