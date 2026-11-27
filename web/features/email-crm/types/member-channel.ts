/**
 * Member-owned CRM channel (table email_crm_channels, JSONB).
 * Platform channels stay in ring-config `emailCrm.channels[]`.
 */

import type { EmailCrmChannelFlow } from '@/lib/ring-config-types'

export type MemberChannelKind = 'imap'

export interface MemberChannelAiSettings {
  /** Analyse inbound mail and generate reply drafts (billed to the owner). */
  autoDraft: boolean
  /** Opt-in auto-send under the existing auto-send safety rules. Default off. */
  autoSend: boolean
  /** Consultant persona, e.g. "Sales consultant for WOW Studio". */
  persona: string
  /** Tone guidance, e.g. "warm, concise, Ukrainian first". */
  tone: string
  /** Free-form business facts the consultant may use. */
  instructions: string
}

export interface MemberChannelStatus {
  lastPollAt?: string | null
  lastError?: string | null
  /** Set when the owner's credits ran out; AI stops, mail is still stored. */
  billingPaused?: boolean
  billingPausedAt?: string | null
}

export interface MemberChannelRecord extends Record<string, unknown> {
  ownerUserId: string
  name: string
  kind: MemberChannelKind
  flow: EmailCrmChannelFlow
  enabled: boolean
  imap: { host: string; port: number; user: string; mailbox: string; tls: boolean }
  smtp: { host: string; port: number; user: string; from?: string | null }
  secretsEnc: { imapPassword?: string | null; smtpPassword?: string | null }
  ai: MemberChannelAiSettings
  status: MemberChannelStatus
  createdAt: string
  updatedAt: string
  disabledAt?: string | null
}

/** Safe shape for APIs: no secrets, only presence flags. */
export interface PublicMemberChannel {
  id: string
  ownerUserId: string
  name: string
  kind: MemberChannelKind
  flow: EmailCrmChannelFlow
  enabled: boolean
  imapHost: string
  imapPort: number
  imapUser: string
  mailbox: string
  smtpHost: string
  smtpPort: number
  smtpUser: string
  smtpFrom: string | null
  hasImapPassword: boolean
  hasSmtpPassword: boolean
  ai: MemberChannelAiSettings
  status: MemberChannelStatus
  createdAt: string
  updatedAt: string
}

export const DEFAULT_MEMBER_CHANNEL_AI: MemberChannelAiSettings = {
  autoDraft: true,
  autoSend: false,
  persona: '',
  tone: '',
  instructions: '',
}
