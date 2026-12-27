/**
 * Ring L1 CRM Campaign Tracker — Phase A Types
 * Unified JSONB data model: crm_prospect_pools, crm_prospects, crm_prospect_messages.
 */

export const CRM_CAMPAIGN_COLLECTIONS = {
  pools: 'crm_prospect_pools',
  prospects: 'crm_prospects',
  messages: 'crm_prospect_messages',
} as const

export const DEFAULT_POOL_STAGES = [
  'new',
  'prepared',
  'contacted',
  'replied',
  'qualified',
  'converted',
  'skipped',
] as const

export type PoolStatus = 'active' | 'archived' | 'deleted'
export type ProspectKind = 'person' | 'entity'
export type ProspectStatus =
  | 'new'
  | 'prepared'
  | 'contacted'
  | 'replied'
  | 'qualified'
  | 'converted'
  | 'skipped'
  | 'deleted'

export type MessageChannel =
  | 'email'
  | 'website_form'
  | 'linkedin'
  | 'x'
  | 'telegram'
  | 'manual'

export type MessageDirection = 'outbound' | 'inbound'
export type MessageDeliveryMode = 'draft' | 'smtp_sent' | 'logged'
export type MessageStatus =
  | 'draft'
  | 'queued'
  | 'held'
  | 'sending'
  | 'sent'
  | 'submitted'
  | 'replied'
  | 'bounced'
  | 'failed'
  | 'deleted'

export interface CrmProspectPool {
  id: string
  slug: string
  name: string
  description?: string
  campaignTag: string
  status: PoolStatus
  ownerUserId: string
  defaultChannelId?: string
  stages: string[]
  startDate?: string
  targetEndDate?: string
  tags: string[]
  metadata?: Record<string, unknown>
  createdAt: string
  updatedAt: string
  deletedAt?: string
  deletedBy?: string
}

export interface CrmProspect {
  id: string
  kind: ProspectKind
  status: ProspectStatus
  poolIds: string[]
  stageByPool: Record<string, string>
  /** Same-clone entities.id only (no cross-clone reference). */
  linkedEntityId?: string
  parentProspectId?: string
  ringUserId?: string
  contactId?: string
  ownerUserId: string
  name: string
  organization: string
  role?: string
  email?: string
  altEmails: string[]
  domain?: string
  phone?: string
  website?: string
  contactFormUrl?: string
  socialLinks?: Record<string, string>
  country?: string
  focusCategory?: string
  language?: string
  relationship?: string
  ringAngle?: string
  suggestedAsk?: string
  rank?: number
  batch?: string
  source?: string
  tags: string[]
  notes?: string
  lastContactedAt?: string
  lastRepliedAt?: string
  totalMessages: number
  unsubscribed?: boolean
  bounced?: boolean
  createdAt: string
  updatedAt: string
  deletedAt?: string
  deletedBy?: string
}

export interface CrmProspectMessage {
  id: string
  prospectId?: string
  poolId?: string
  campaignTag?: string
  domain?: string
  channel: MessageChannel
  direction: MessageDirection
  deliveryMode: MessageDeliveryMode
  status: MessageStatus
  channelId?: string
  fromDisplayName?: string
  fromEmail?: string
  recipientEmail?: string
  company?: string
  subject: string
  body: string
  linklessHtml: boolean
  targetUrl?: string
  messageId?: string
  inReplyTo?: string
  threadId?: string
  sequenceId?: string
  sequenceStep?: number
  variant?: string
  batch?: string
  sentAt?: string
  replyAt?: string
  replySummary?: string
  error?: string
  notes?: string
  createdBy: string
  updatedBy: string
  createdAt: string
  updatedAt: string
  deletedAt?: string
  deletedBy?: string
}

export interface GuardrailIssue {
  code:
    | 'contains_url'
    | 'contains_www'
    | 'contains_html_link'
    | 'contains_bio_line'
    | 'contains_em_en_dash'
    | 'multiple_recipients'
    | 'missing_recipient'
    | 'missing_subject'
    | 'missing_body'
  severity: 'error' | 'warning'
  message: string
  match?: string
}

export interface GuardrailReport {
  ok: boolean
  errors: GuardrailIssue[]
  warnings: GuardrailIssue[]
}

export interface CsvImportReport {
  dryRun: boolean
  poolId: string
  totalRows: number
  toCreate: number
  toUpdate: number
  duplicatesMerged: number
  messagesLogged: number
  unmappedStatuses: string[]
  missingEmailCount: number
  warnings: string[]
}

export interface ReplyAttributionResult {
  matched: boolean
  kind?: 'reply' | 'bounce'
  matchedBy?: 'header' | 'email' | 'domain'
  prospectId?: string
  poolId?: string
  originalMessageId?: string
  loggedMessageId?: string
}
