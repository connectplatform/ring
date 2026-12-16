import {
  normalizeTelegramIdHint,
  shouldSkipTelegramMiniAppSignIn,
} from '@/features/telegram-mini-app/lib/telegram-session-guard'
import {
  cloudStorageGet,
  cloudStorageRemove,
  cloudStorageSet,
  isTelegramCloudStorageAvailable,
} from '@/features/telegram-mini-app/lib/telegram-cloud-storage'
import { requestTelegramWriteAccess } from '@/features/telegram-mini-app/lib/telegram-write-access'
import { readTelegramUnsafeUser, type TelegramWebAppKit } from '@/features/telegram-mini-app/lib/telegram-web-app'

describe('telegram session guard', () => {
  it('normalizes numeric and string ids', () => {
    expect(normalizeTelegramIdHint(12345)).toBe('12345')
    expect(normalizeTelegramIdHint(' 12345 ')).toBe('12345')
    expect(normalizeTelegramIdHint(undefined)).toBe('')
    expect(normalizeTelegramIdHint(null)).toBe('')
  })

  it('skips signIn only when the session already belongs to the same Telegram user', () => {
    expect(shouldSkipTelegramMiniAppSignIn('42', 42)).toBe(true)
    expect(shouldSkipTelegramMiniAppSignIn('42', '42')).toBe(true)
  })

  it('re-runs signIn for a leftover session of another user', () => {
    expect(shouldSkipTelegramMiniAppSignIn('41', 42)).toBe(false)
  })

  it('re-runs signIn when either side is missing', () => {
    expect(shouldSkipTelegramMiniAppSignIn(undefined, 42)).toBe(false)
    expect(shouldSkipTelegramMiniAppSignIn('42', undefined)).toBe(false)
    expect(shouldSkipTelegramMiniAppSignIn('', '')).toBe(false)
  })
})

function makeTg(overrides: Partial<TelegramWebAppKit> = {}, version = true): TelegramWebAppKit {
  const store = new Map<string, string>()
  return {
    initData: 'query_id=1',
    isVersionAtLeast: () => version,
    CloudStorage: {
      setItem: (k, v, cb) => {
        store.set(k, v)
        cb?.(null, true)
      },
      getItem: (k, cb) => cb(null, store.get(k) ?? ''),
      removeItem: (k, cb) => {
        store.delete(k)
        cb?.(null, true)
      },
    },
    ...overrides,
  }
}

describe('telegram cloud storage', () => {
  it('round-trips values inside Telegram', async () => {
    const tg = makeTg()
    expect(isTelegramCloudStorageAvailable(tg)).toBe(true)
    expect(await cloudStorageSet('draft_1', '{"a":1}', tg)).toBe(true)
    expect(await cloudStorageGet('draft_1', tg)).toBe('{"a":1}')
    expect(await cloudStorageRemove('draft_1', tg)).toBe(true)
    expect(await cloudStorageGet('draft_1', tg)).toBeNull()
  })

  it('rejects invalid keys and oversized values', async () => {
    const tg = makeTg()
    expect(await cloudStorageSet('bad key', 'x', tg)).toBe(false)
    expect(await cloudStorageSet('ok', 'x'.repeat(4097), tg)).toBe(false)
  })

  it('is a no-op outside Telegram or on old clients', async () => {
    expect(await cloudStorageGet('k', makeTg({ initData: '' }))).toBeNull()
    expect(await cloudStorageSet('k', 'v', makeTg({}, false))).toBe(false)
    expect(await cloudStorageGet('k', null)).toBeNull()
  })
})

describe('telegram write access', () => {
  it('reports unsupported outside Telegram', async () => {
    expect(await requestTelegramWriteAccess(null)).toBe('unsupported')
    expect(await requestTelegramWriteAccess(makeTg({ requestWriteAccess: undefined }))).toBe('unsupported')
  })

  it('short-circuits when the user already allows messages', async () => {
    const request = jest.fn()
    const tg = makeTg({ requestWriteAccess: request, initDataUnsafe: { user: { id: 1, allows_write_to_pm: true } } })
    expect(await requestTelegramWriteAccess(tg)).toBe('granted')
    expect(request).not.toHaveBeenCalled()
  })

  it('maps the callback to granted or denied', async () => {
    expect(await requestTelegramWriteAccess(makeTg({ requestWriteAccess: (cb) => cb?.(true) }))).toBe('granted')
    expect(await requestTelegramWriteAccess(makeTg({ requestWriteAccess: (cb) => cb?.(false) }))).toBe('denied')
  })
})

describe('readTelegramUnsafeUser', () => {
  it('returns the unsafe user only inside Telegram', () => {
    expect(readTelegramUnsafeUser(makeTg({ initDataUnsafe: { user: { id: 7, first_name: 'Ana' } } }))?.first_name).toBe('Ana')
    expect(readTelegramUnsafeUser(makeTg({ initData: '', initDataUnsafe: { user: { id: 7 } } }))).toBeNull()
  })
})
