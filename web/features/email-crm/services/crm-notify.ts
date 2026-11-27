import 'server-only'

import { logger } from '@/lib/logger'
import { defaultLocale, type Locale } from '@/i18n/shared'

type NotifyCopy = { billingPausedTitle: string; billingPausedBody: string }

const SUPPORTED: Locale[] = ['en', 'uk', 'ru', 'es', 'de'] as Locale[]

async function loadCopy(locale: Locale): Promise<NotifyCopy | null> {
  try {
    const mod = (await import(`@/locales/${locale}/modules/admin.json`)) as {
      default?: { emailCrm?: { notify?: NotifyCopy } }
      emailCrm?: { notify?: NotifyCopy }
    }
    const json = mod.default ?? mod
    return json.emailCrm?.notify ?? null
  } catch {
    return null
  }
}

async function resolveUserLocale(userId: string): Promise<Locale> {
  try {
    const { db } = await import('@/lib/database')
    const res = await db().findDocById<Record<string, unknown>>('users', userId)
    const raw = String(res.data?.locale || res.data?.preferredLocale || res.data?.language || '')
    const short = raw.slice(0, 2).toLowerCase() as Locale
    if (SUPPORTED.includes(short)) return short
  } catch {
    /* default below */
  }
  return defaultLocale as Locale
}

/** Tell the member their AI CRM paused because credits ran out. Best effort. */
export async function notifyCrmBillingPaused(params: {
  ownerUserId: string
  channelId: string
  channelName: string
  locale?: Locale
}): Promise<void> {
  try {
    const locale = params.locale ?? (await resolveUserLocale(params.ownerUserId))
    const copy = (await loadCopy(locale)) ?? (await loadCopy('en' as Locale))
    if (!copy) return
    const { createNotification } = await import('@/features/notifications/services/notification-service')
    const { NotificationType, NotificationPriority } = await import('@/features/notifications/types')
    await createNotification({
      userId: params.ownerUserId,
      type: NotificationType.WALLET_BALANCE_LOW,
      priority: NotificationPriority.HIGH,
      title: copy.billingPausedTitle,
      body: copy.billingPausedBody.replace('{mailbox}', params.channelName),
      actionUrl: `/${locale}/admin/crm/settings`,
      data: { metadata: { kind: 'email_crm_billing_paused', channelId: params.channelId } },
    })
  } catch (err) {
    logger.warn('[CrmNotify] billing pause notification failed', {
      ownerUserId: params.ownerUserId,
      error: (err as Error).message,
    })
  }
}
