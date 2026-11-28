import 'server-only'

import { pathnameWithoutLocale } from '@/lib/seo-metadata'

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

const PUBLIC_HOME: LocaleFileId[] = [
  ...CORE,
  'pages',
  'landing',
  'about',
  'modAuth',
  'modEntities',
  'modOpp',
  'modStore',
  'modMembership',
  'modProfile',
  'modSettings',
  'modWallet',
  // Admin supermenu mounts in global chrome (sidebar / bottom nav) for member+;
  // keep admin + news label SSOT available on every route scope that extends PUBLIC_HOME.
  'modAdmin',
  'modNews',
  'modGames',
]

const PUBLIC_CONTENT: LocaleFileId[] = [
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

const PRESENTATION_EXTRA: LocaleFileId[] = ['pages', 'landing', 'modAuth']

/** Telegram Mini App kit: store, account and orders screens render signed in under /tg-mini-app. */
const TELEGRAM_MINI_APP_EXTRA: LocaleFileId[] = ['telegramMiniApp', 'vendor']

/** Login only: page copy + auth module. No nav, store, curtain, or notifications. */
const AUTH_LEAN: LocaleFileId[] = ['common', 'pages', 'modAuth', 'config']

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

/** Resolve bundle from `x-pathname` (set in proxy.ts). */
export function resolveMessageScope(pathname: string): MessageScope {
  const p = pathnameWithoutLocale(pathname || '/')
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
