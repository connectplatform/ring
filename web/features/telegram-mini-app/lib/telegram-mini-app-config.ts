/**
 * Resolve `ring-config.telegramMiniApp` for the kit. Pure resolver plus a snapshot reader.
 * Brand values (bot username, short name, tab set) come from L2/L3 config, never from L1 code.
 */
import { getSystemConfigSnapshot } from '@/lib/ring-config-core'
import type { TelegramMiniAppConfig, TelegramMiniAppTabConfig } from '@/lib/ring-config-types'
import { isTgMiniAppHref } from './telegram-mini-app-paths'

export type ResolvedTelegramMiniAppConfig = {
  enabled: boolean
  botUsername: string | null
  appShortName: string | null
  tabs: TelegramMiniAppTabConfig[]
  publicBotEnabled: boolean
  useTelegramTheme: boolean
  backButtonHref: string | null
}

function cleanTabs(tabs: unknown): TelegramMiniAppTabConfig[] {
  if (!Array.isArray(tabs)) return []
  return tabs.filter(
    (t): t is TelegramMiniAppTabConfig =>
      Boolean(t) &&
      typeof (t as TelegramMiniAppTabConfig).id === 'string' &&
      typeof (t as TelegramMiniAppTabConfig).href === 'string' &&
      isTgMiniAppHref((t as TelegramMiniAppTabConfig).href),
  )
}

export function resolveTelegramMiniAppConfig(
  raw: TelegramMiniAppConfig | null | undefined,
): ResolvedTelegramMiniAppConfig {
  const cfg = raw ?? {}
  const bot = typeof cfg.botUsername === 'string' ? cfg.botUsername.trim().replace(/^@/, '') : ''
  const app = typeof cfg.appShortName === 'string' ? cfg.appShortName.trim() : ''
  return {
    enabled: cfg.enabled === true,
    botUsername: bot || null,
    appShortName: app || null,
    tabs: cleanTabs(cfg.tabs),
    publicBotEnabled: cfg.publicBot?.enabled === true,
    useTelegramTheme: cfg.theme?.useTelegramTheme !== false,
    backButtonHref: typeof cfg.backButtonHref === 'string' && cfg.backButtonHref ? cfg.backButtonHref : null,
  }
}

/** Snapshot read (server and client; ring-config is bundled). */
export function getTelegramMiniAppConfig(): ResolvedTelegramMiniAppConfig {
  return resolveTelegramMiniAppConfig(getSystemConfigSnapshot().telegramMiniApp)
}
