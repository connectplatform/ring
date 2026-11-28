import { act, renderHook } from '@testing-library/react'

const push = jest.fn()
let pathname = '/tg-mini-app/store/p1'
jest.mock('next/navigation', () => ({
  usePathname: () => pathname,
  useRouter: () => ({ push }),
}))
jest.mock('next-intl', () => ({ useLocale: () => 'uk' }))

import { useTelegramBackButton } from '@/features/telegram-mini-app/hooks/use-telegram-back-button'
import { useTelegramMainButton } from '@/features/telegram-mini-app/hooks/use-telegram-main-button'

type Handler = () => void

function installTelegram({ inside = true, version = true } = {}) {
  const back = { handlers: [] as Handler[], show: jest.fn(), hide: jest.fn(),
    onClick: jest.fn((h: Handler) => back.handlers.push(h)),
    offClick: jest.fn((h: Handler) => { back.handlers = back.handlers.filter((x) => x !== h) }) }
  const main = { handlers: [] as Handler[], setText: jest.fn(), show: jest.fn(), hide: jest.fn(),
    enable: jest.fn(), disable: jest.fn(), showProgress: jest.fn(), hideProgress: jest.fn(),
    onClick: jest.fn((h: Handler) => main.handlers.push(h)),
    offClick: jest.fn((h: Handler) => { main.handlers = main.handlers.filter((x) => x !== h) }) }
  ;(window as unknown as { Telegram: unknown }).Telegram = {
    WebApp: {
      initData: inside ? 'query_id=1' : '',
      isVersionAtLeast: () => version,
      BackButton: back,
      MainButton: main,
    },
  }
  return { back, main }
}

afterEach(() => {
  delete (window as unknown as { Telegram?: unknown }).Telegram
  push.mockReset()
  pathname = '/tg-mini-app/store/p1'
})

describe('useTelegramBackButton', () => {
  it('shows the button and navigates to the localized logical parent', () => {
    const { back } = installTelegram()
    renderHook(() => useTelegramBackButton())
    expect(back.show).toHaveBeenCalled()
    act(() => back.handlers[0]())
    expect(push).toHaveBeenCalledWith('/uk/tg-mini-app/store')
  })

  it('hides on the Mini App root', () => {
    pathname = '/tg-mini-app'
    const { back } = installTelegram()
    renderHook(() => useTelegramBackButton())
    expect(back.hide).toHaveBeenCalled()
    expect(back.handlers).toHaveLength(0)
  })

  it('prefers onBack and keeps handlers balanced across rerenders and unmount', () => {
    const { back } = installTelegram()
    const onBack = jest.fn()
    const { rerender, unmount } = renderHook(({ cb }) => useTelegramBackButton({ onBack: cb }), {
      initialProps: { cb: onBack },
    })
    rerender({ cb: onBack })
    expect(back.handlers).toHaveLength(1)
    act(() => back.handlers[0]())
    expect(onBack).toHaveBeenCalled()
    expect(push).not.toHaveBeenCalled()
    unmount()
    expect(back.handlers).toHaveLength(0)
  })

  it('is a no-op outside Telegram or on old clients', () => {
    const { back } = installTelegram({ inside: false })
    renderHook(() => useTelegramBackButton())
    expect(back.show).not.toHaveBeenCalled()
    const old = installTelegram({ version: false })
    renderHook(() => useTelegramBackButton())
    expect(old.back.show).not.toHaveBeenCalled()
  })
})

describe('useTelegramMainButton', () => {
  it('reports supported, sets text/state, uses the latest onClick and cleans up', () => {
    const { main } = installTelegram()
    const first = jest.fn()
    const second = jest.fn()
    const { result, rerender, unmount } = renderHook(
      (props: { onClick: () => void; progress?: boolean }) =>
        useTelegramMainButton({ text: 'Pay', onClick: props.onClick, progress: props.progress }),
      { initialProps: { onClick: first } },
    )
    expect(result.current.supported).toBe(true)
    expect(main.setText).toHaveBeenCalledWith('Pay')
    expect(main.show).toHaveBeenCalled()
    rerender({ onClick: second, progress: true })
    expect(main.handlers).toHaveLength(1)
    expect(main.showProgress).toHaveBeenCalledWith(false)
    act(() => main.handlers[0]())
    expect(second).toHaveBeenCalled()
    expect(first).not.toHaveBeenCalled()
    unmount()
    expect(main.handlers).toHaveLength(0)
    expect(main.hide).toHaveBeenCalled()
  })

  it('returns supported=false outside Telegram so the screen renders its own button', () => {
    installTelegram({ inside: false })
    const { result } = renderHook(() => useTelegramMainButton({ text: 'Pay', onClick: () => undefined }))
    expect(result.current.supported).toBe(false)
  })
})
