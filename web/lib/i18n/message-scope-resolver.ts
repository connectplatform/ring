import { pathnameWithoutLocaleClient } from '@/lib/pathname-without-locale'

/** Cached message bundles — smaller payloads for marketing / route groups. */
export type MessageScope =
  | 'public-home'
  | 'public'
  | 'public-store'
  | 'public-news'
  | 'authenticated'
  | 'admin'
  | 'confidential'
  | 'presentation'
  | 'auth'
  | 'telegram-mini-app'
  | 'full'

export type LocaleFileId =
  | 'common'
  | 'pages'
  | 'editor'
  | 'emails'
  | 'seo'
  | 'config'
  | 'about'
  | 'about-publisher'
  | 'calculator'
  | 'support'
  | 'roadmap'
  | 'terms'
  | 'filters'
  | 'search'
  | 'comments'
  | 'privacy'
  | 'landing'
  | 'intro'
  | 'navigation'
  | 'global-impact'
  | 'tokenomics'
  | 'ai-web3'
  | 'contact'
  | 'docs'
  | 'meetups'
  | 'pets'
  | 'places'
  | 'subscriptions'
  | 'reviews'
  | 'modAuth'
  | 'modEntities'
  | 'modOpp'
  | 'modMessenger'
  | 'modGames'
  | 'modTasks'
  | 'modContacts'
  | 'modFileCabinet'
  | 'modWallet'
  | 'modStore'
  | 'modProfile'
  | 'modAdmin'
  | 'modSettings'
  | 'modMembership'
  | 'modNft'
  | 'modGenerativeMedia'
  | 'modNews'
  | 'modMoodPlayer'
  | 'modNotifications'
  | 'modRefcodes'
  | 'modDao'
  | 'modAccount'
  | 'modOnboarding'
  | 'modCurtain'
  | 'vendor'
  | 'confidential'
  | 'telegramMiniApp'

const CORE: LocaleFileId[] = ['common', 'navigation', 'seo', 'config', 'modOnboarding', 'modCurtain']

/**
 * Anonymous first paint. Navigation always reads entities / opportunities / store
 * titles. Admin, profile, wallet, news, membership, and about stay off home.
 */
const PUBLIC_HOME: LocaleFileId[] = [
  ...CORE,
  'pages',
  'landing',
  'modAuth',
  'modEntities',
  'modOpp',
  'modStore',
  'modMessenger',
  'modGames',
]

const PUBLIC_CONTENT: LocaleFileId[] = [
  'about',
  'terms',
  'privacy',
  'filters',
  'search',
  'comments',
  'about-publisher',
  'calculator',
  'support',
  'roadmap',
  'global-impact',
  'tokenomics',
  'ai-web3',
  'contact',
  'docs',
  'modDao',
  'modMoodPlayer',
  'modFileCabinet',
  'modMembership',
]

const PUBLIC_STORE_EXTRA: LocaleFileId[] = ['vendor']

const PUBLIC_NEWS_EXTRA: LocaleFileId[] = ['modNews', 'modMoodPlayer']

const AUTHENTICATED_EXTRA: LocaleFileId[] = [
  'modProfile',
  'modSettings',
  'modWallet',
  'modAccount',
  'modRefcodes',
  'modMessenger',
  'modTasks',
  'modContacts',
  'modFileCabinet',
  'modNft',
  'modGenerativeMedia',
  'modMoodPlayer',
  'modNotifications',
  'modNews',
  'modGames',
  'modAdmin',
  'vendor',
  'editor',
  'meetups',
  'pets',
  'places',
  'subscriptions',
  'reviews',
]

const ADMIN_EXTRA: LocaleFileId[] = ['modAdmin', 'modRefcodes', 'modDao', 'emails', 'editor', 'modNews']

const CONFIDENTIAL_EXTRA: LocaleFileId[] = ['confidential']

const PRESENTATION_EXTRA: LocaleFileId[] = [
  'pages',
  'landing',
  'intro',
  'about',
  'modAuth',
  'modEntities',
  'modOpp',
  'modStore',
]

/** Telegram Mini App kit: store, account and orders screens render signed in under /tg-mini-app. */
const TELEGRAM_MINI_APP_EXTRA: LocaleFileId[] = ['telegramMiniApp', 'vendor']

/** Login sheet: page copy, auth module, and navigation labels for the utility row. */
const AUTH_LEAN: LocaleFileId[] = ['common', 'pages', 'modAuth', 'config', 'navigation']

const ALL_FILES: LocaleFileId[] = [
  ...CORE,
  'pages',
  'editor',
  'emails',
  'about',
  'about-publisher',
  'calculator',
  'support',
  'roadmap',
  'terms',
  'filters',
  'search',
  'comments',
  'privacy',
  'landing',
  'intro',
  'global-impact',
  'tokenomics',
  'ai-web3',
  'contact',
  'docs',
  'meetups',
  'pets',
  'places',
  'subscriptions',
  'reviews',
  'modAuth',
  'modEntities',
  'modOpp',
  'modMessenger',
  'modGames',
  'modTasks',
  'modContacts',
  'modFileCabinet',
  'modWallet',
  'modStore',
  'modProfile',
  'modAdmin',
  'modSettings',
  'modMembership',
  'modNft',
  'modGenerativeMedia',
  'modNews',
  'modMoodPlayer',
  'modNotifications',
  'modRefcodes',
  'modDao',
  'modAccount',
  'vendor',
  'confidential',
  'telegramMiniApp',
]

function unique(ids: LocaleFileId[]): LocaleFileId[] {
  return [...new Set(ids)]
}

export const MESSAGE_SCOPES: readonly MessageScope[] = [
  'public-home',
  'public',
  'public-store',
  'public-news',
  'authenticated',
  'admin',
  'confidential',
  'presentation',
  'auth',
  'telegram-mini-app',
  'full',
] as const

export function isMessageScope(value: string): value is MessageScope {
  return (MESSAGE_SCOPES as readonly string[]).includes(value)
}

export function getLocaleFileIdsForScope(scope: MessageScope): LocaleFileId[] {
  switch (scope) {
    case 'public-home':
      return unique(PUBLIC_HOME)
    case 'public':
      return unique([...PUBLIC_HOME, ...PUBLIC_CONTENT])
    case 'public-store':
      return unique([...PUBLIC_HOME, ...PUBLIC_CONTENT, ...PUBLIC_STORE_EXTRA])
    case 'public-news':
      return unique([...PUBLIC_HOME, ...PUBLIC_CONTENT, ...PUBLIC_NEWS_EXTRA])
    case 'authenticated':
      return unique([...PUBLIC_HOME, ...PUBLIC_CONTENT, ...AUTHENTICATED_EXTRA])
    case 'admin':
      return unique([...PUBLIC_HOME, ...PUBLIC_CONTENT, ...AUTHENTICATED_EXTRA, ...ADMIN_EXTRA])
    case 'confidential':
      return unique([...PUBLIC_HOME, ...PUBLIC_CONTENT, ...CONFIDENTIAL_EXTRA, 'modProfile', 'modSettings'])
    case 'presentation':
      return unique([...CORE, ...PRESENTATION_EXTRA])
    case 'auth':
      return unique(AUTH_LEAN)
    case 'telegram-mini-app':
      return unique([
        ...PUBLIC_HOME,
        ...PUBLIC_CONTENT,
        ...AUTHENTICATED_EXTRA,
        ...TELEGRAM_MINI_APP_EXTRA,
      ])
    case 'full':
    default:
      return unique(ALL_FILES)
  }
}

/** True when every file in `needed` is already present in `loaded`. */
export function scopeCovers(loaded: MessageScope, needed: MessageScope): boolean {
  if (loaded === needed || loaded === 'full') return true
  const have = new Set(getLocaleFileIdsForScope(loaded))
  return getLocaleFileIdsForScope(needed).every((id) => have.has(id))
}

export function scopesCover(loaded: Iterable<MessageScope>, needed: MessageScope): boolean {
  for (const scope of loaded) {
    if (scopeCovers(scope, needed)) return true
  }
  return false
}

const PUBLIC_DIRECTORY_RESERVED = new Set(['add', 'my', 'status'])

/** Public browse + detail for entities/opportunities. Create/edit/my stay authenticated. */
export function isPublicDirectoryPath(pathname: string): boolean {
  const p = pathnameWithoutLocaleClient(pathname || '/')
  const normalized = p === '' ? '/' : p
  if (normalized === '/entities' || normalized === '/opportunities') return true
  const detail = /^\/(entities|opportunities)\/([^/]+)$/.exec(normalized)
  if (!detail) return false
  return !PUBLIC_DIRECTORY_RESERVED.has(detail[2])
}

/** Resolve bundle from a request or client pathname (`localePrefix: as-needed`). */
export function resolveMessageScope(pathname: string): MessageScope {
  const p = pathnameWithoutLocaleClient(pathname || '/')
  const normalized = p === '' ? '/' : p

  if (normalized === '/login') return 'auth'
  if (normalized === '/tg-mini-app' || normalized.startsWith('/tg-mini-app/')) {
    return 'telegram-mini-app'
  }
  if (normalized.startsWith('/account/')) return 'authenticated'
  if (normalized.startsWith('/admin')) return 'admin'
  if (normalized.startsWith('/confidential')) return 'confidential'
  if (normalized.startsWith('/docs/roadmap')) return 'confidential'
  if (normalized.startsWith('/intro')) return 'presentation'
  if (normalized.startsWith('/settings')) return 'authenticated'
  if (normalized.startsWith('/warehouses')) return 'authenticated'
  // Indexable public lists must not inherit the authenticated dictionary (admin/profile/wallet).
  if (isPublicDirectoryPath(normalized)) return 'public'
  if (
    /^\/(profile|settings|wallet|refcodes|vendor|entities|opportunities|contacts|notifications|messages|meetups|pets|places|editor|publications|my-news|my-jobs|my-orders|favorites)(\/|$)/.test(
      normalized,
    ) ||
    normalized.startsWith('/membership/success') ||
    normalized.startsWith('/membership/failure')
  ) {
    return 'authenticated'
  }
  // /[username] profile — falls through to `return 'public'` below
  if (normalized.startsWith('/store/checkout') || normalized.startsWith('/store/settings')) {
    return 'authenticated'
  }
  if (normalized === '/') return 'public-home'
  if (normalized.startsWith('/store') || normalized.startsWith('/marketplace')) return 'public-store'
  if (normalized.startsWith('/news')) return 'public-news'
  if (normalized.startsWith('/dao')) return 'public'
  return 'public'
}

export function isPrivateMessageScope(scope: MessageScope): boolean {
  return scope === 'admin' || scope === 'confidential'
}
