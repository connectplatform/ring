/**
 * Newsletter module types (L1). Collections from migration 061.
 */
export type NewsletterChannel = 'email' | 'telegram'
export type NewsletterListKind = 'weekly_news' | 'monthly' | 'custom'
export type SubscriberStatus = 'pending' | 'active' | 'unsubscribed' | 'bounced'
export type SubscriberSource = 'public_form' | 'admin_manual' | 'csv_import' | 'telegram_bot'
export type ConsentMethod = 'public_form' | 'admin_attestation' | 'telegram_command' | 'none'

export const NEWSLETTER_COLLECTIONS = {
  lists: 'newsletter_lists',
  subscribers: 'newsletter_subscribers',
  campaigns: 'newsletter_campaigns',
  deliveries: 'newsletter_deliveries',
} as const

export interface NewsletterList {
  id: string
  slug: string
  name: string
  kind: NewsletterListKind
  channels: NewsletterChannel[]
  /** Optional override of newsletter.senderChannelId (still checked against excludedChannelIds). */
  senderChannelId?: string | null
  defaultLocale: string
  isDefault: boolean
  enabled: boolean
  createdAt?: string
  updatedAt?: string
}

export interface ConsentRecord {
  method: ConsentMethod
  at: string
  /** Admin user id/email when method is admin_attestation. */
  attestedBy?: string | null
  note?: string | null
  /** sha256 of client ip + secret (never the raw ip). */
  ipHash?: string | null
}

export interface NewsletterSubscriber {
  id: string
  email?: string | null
  telegramId?: string | null
  /** false after Telegram 403 (blocked bot); deliveries skip it. */
  telegramReachable?: boolean
  userId?: string | null
  name?: string | null
  locale: string
  status: SubscriberStatus
  listIds: string[]
  source: SubscriberSource
  consent: ConsentRecord
  confirmedAt?: string | null
  unsubscribedAt?: string | null
  bounceCount?: number
  createdAt: string
  updatedAt: string
}

export type CampaignType = 'weekly_news' | 'monthly' | 'custom'
export type CampaignStatus = 'draft' | 'approved' | 'sending' | 'sent' | 'cancelled'
export type CampaignChannel = 'email' | 'telegram' | 'both'

/** Rendered snapshot per locale. html/text carry the %%UNSUBSCRIBE_URL%% placeholder. */
export interface CampaignLocaleContent {
  subject: string
  html: string
  text: string
  telegramHtml?: string
}

export interface NewsletterCampaign {
  id: string
  type: CampaignType
  listId: string
  channel: CampaignChannel
  senderChannelId: string
  defaultLocale: string
  content: Record<string, CampaignLocaleContent>
  status: CampaignStatus
  periodStart?: string | null
  periodEnd?: string | null
  articleCount?: number
  scheduledAt?: string | null
  approvedBy?: string | null
  approvedAt?: string | null
  startedAt?: string | null
  completedAt?: string | null
  createdBy?: string | null
  stats?: { sent: number; failed: number; skipped: number }
  lastError?: string | null
  createdAt: string
  updatedAt: string
}

export type DeliveryStatus = 'sent' | 'failed' | 'skipped'

export interface NewsletterDelivery {
  id: string
  campaignId: string
  subscriberId: string
  channel: NewsletterChannel
  status: DeliveryStatus
  attempts: number
  error?: string | null
  providerMessageId?: string | null
  sentAt?: string | null
  updatedAt: string
}

export const UNSUBSCRIBE_URL_PLACEHOLDER = '%%UNSUBSCRIBE_URL%%'
