'use client'

import { useEffect, useRef, useState } from 'react'
import {
  getTelegramWebApp,
  isInsideTelegramMiniApp,
  telegramSupports,
  type TelegramSecondaryButtonPosition,
} from '../lib/telegram-web-app'

export type UseTelegramSecondaryButtonOptions = {
  text: string
  onClick: () => void
  /** Default true. False hides the SecondaryButton for this screen. */
  visible?: boolean
  /** Default true. */
  enabled?: boolean
  /** Default 'left' (next to the MainButton). */
  position?: TelegramSecondaryButtonPosition
}

/**
 * Generic Telegram SecondaryButton (Bot API 7.10+) for one screen, for example "Skip".
 * No-op outside Telegram or on older clients. Returns `supported`: when false the caller
 * renders its own web button. Hides on unmount; click handler is held in a ref.
 */
export function useTelegramSecondaryButton(options: UseTelegramSecondaryButtonOptions): { supported: boolean } {
  const { text, onClick, visible = true, enabled = true, position = 'left' } = options
  const handlerRef = useRef(onClick)
  handlerRef.current = onClick
  const [supported, setSupported] = useState(false)

  useEffect(() => {
    const tg = getTelegramWebApp()
    const button = tg?.SecondaryButton
    if (!isInsideTelegramMiniApp(tg) || !button || !telegramSupports(tg, '7.10')) {
      setSupported(false)
      return
    }
    setSupported(true)
    const handler = () => handlerRef.current()
    button.onClick(handler)
    return () => {
      try {
        button.offClick(handler)
        button.hide()
      } catch {
        /* ignore */
      }
    }
  }, [])

  useEffect(() => {
    if (!supported) return
    const button = getTelegramWebApp()?.SecondaryButton
    if (!button) return
    try {
      if (typeof button.setParams === 'function') {
        button.setParams({ text, position, is_active: enabled, is_visible: visible })
      } else {
        button.setText(text)
        if (enabled) button.enable()
        else button.disable()
        if (visible) button.show()
        else button.hide()
      }
    } catch {
      /* ignore */
    }
  }, [supported, text, visible, enabled, position])

  return { supported }
}
