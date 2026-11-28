import { afterEach, describe, expect, it, jest } from '@jest/globals'
import { openExternal } from '@/features/telegram-mini-app/lib/telegram-open-link'
import { hapticImpact, hapticNotify } from '@/features/telegram-mini-app/lib/telegram-haptics'

type Win = Window & { Telegram?: unknown }

afterEach(() => {
  delete (window as Win).Telegram
})

describe('openExternal', () => {
  it('uses openLink inside Telegram and openTelegramLink for t.me', () => {
    const openLink = jest.fn()
    const openTelegramLink = jest.fn()
    const tg = { initData: 'query_id=1', openLink, openTelegramLink }
    expect(openExternal('https://example.org/pay', { tryInstantView: true }, tg)).toBe('open-link')
    expect(openLink).toHaveBeenCalledWith('https://example.org/pay', { try_instant_view: true })
    expect(openExternal('https://t.me/demo_bot', {}, tg)).toBe('telegram-link')
    expect(openTelegramLink).toHaveBeenCalledWith('https://t.me/demo_bot')
  })

  it('rejects non-http urls', () => {
    expect(openExternal('javascript:alert(1)', {}, null)).toBe('rejected')
  })

  it('falls back to a new window outside Telegram', () => {
    const open = jest.spyOn(window, 'open').mockImplementation(() => null)
    expect(openExternal('https://example.org', { fallback: 'blank' }, { initData: '' })).toBe('window')
    expect(open).toHaveBeenCalledWith('https://example.org', '_blank', 'noopener,noreferrer')
    open.mockRestore()
  })
})

describe('haptics', () => {
  it('no-ops outside Telegram', () => {
    expect(() => hapticImpact()).not.toThrow()
    expect(() => hapticNotify('success')).not.toThrow()
  })

  it('fires inside Telegram on 6.1+', () => {
    const impactOccurred = jest.fn()
    const notificationOccurred = jest.fn()
    ;(window as Win).Telegram = {
      WebApp: {
        initData: 'query_id=1',
        isVersionAtLeast: (v: string) => Number(v) <= 7,
        HapticFeedback: { impactOccurred, notificationOccurred, selectionChanged: jest.fn() },
      },
    }
    hapticImpact('medium')
    hapticNotify('success')
    expect(impactOccurred).toHaveBeenCalledWith('medium')
    expect(notificationOccurred).toHaveBeenCalledWith('success')
  })
})
