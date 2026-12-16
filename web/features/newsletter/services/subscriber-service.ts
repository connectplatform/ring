/**
 * Subscriber service: public subscribe, admin add / CSV import with consent attestation,
 * unsubscribe (token or Telegram), export.
 *
 * Consent policy (Ray, Dec 2026): public subscribe is active immediately; admin may attest
 * consent for manual adds and CSV imports. Without attestation imported rows stay 'pending'
 * and never receive mail.
 */
import type {
  ConsentRecord,
  NewsletterSubscriber,
  SubscriberSource,
} from '../types'
import { emailSubscriberId, normalizeEmail, parseCsv, telegramSubscriberId, toCsvCell } from '../lib/email-utils'
import { signNewsletterToken, verifyNewsletterToken } from '../lib/newsletter-token'
import type { NewsletterStore } from './newsletter-store'
import { getListBySlug } from './list-service'

export interface SubscribeResult {
  subscriber: NewsletterSubscriber
  created: boolean
  /** Signed unsubscribe token for the List-Unsubscribe header of the first mail. Never returned to the browser. */
  unsubscribeToken: string
  listUnsubscribeHeaders: Record<string, string>
}

export function buildUnsubscribeUrl(baseUrl: string, token: string, locale?: string): string {
  const q = new URLSearchParams({ t: token })
  if (locale) q.set('l', locale)
  return baseUrl.replace(/\/$/, '') + '/api/newsletter/unsubscribe?' + q.toString()
}

/** RFC 8058 headers. https URL only (no mailto: nobody processes unsubscribe mail automatically). */
export function buildListUnsubscribeHeaders(unsubscribeUrl: string): Record<string, string> {
  return {
    'List-Unsubscribe': '<' + unsubscribeUrl + '>',
    'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
  }
}

function addList(listIds: string[] | undefined, listId: string): string[] {
  const set = new Set(listIds ?? [])
  set.add(listId)
  return [...set]
}

export interface SubscribeEmailInput {
  email: string
  listSlug: string
  locale: string
  source: SubscriberSource
  consent: ConsentRecord
  name?: string | null
  userId?: string | null
  /** Only for admin attestation flows: re-activate unsubscribed rows (default false: opt-out wins). */
  allowReactivate?: boolean
}

export class NewsletterError extends Error {
  constructor(readonly code: 'invalid_email' | 'unknown_list' | 'list_disabled' | 'no_secret', message?: string) {
    super(message ?? code)
  }
}

export async function subscribeEmail(
  store: NewsletterStore,
  input: SubscribeEmailInput,
  ctx: { secret: string; baseUrl: string; now?: Date },
): Promise<SubscribeResult> {
  const email = normalizeEmail(input.email)
  if (!email) throw new NewsletterError('invalid_email')
  if (!ctx.secret) throw new NewsletterError('no_secret')
  const list = await getListBySlug(store, input.listSlug)
  if (!list) throw new NewsletterError('unknown_list')
  if (!list.enabled) throw new NewsletterError('list_disabled')
  const now = (ctx.now ?? new Date()).toISOString()
  const id = emailSubscriberId(email)
  const existing = await store.getSubscriber(id)

  // Public form: active immediately.
  // TODO(subscriptions): implement double opt-in email confirmation flow (TBD). When it lands, a
  // public_form subscribe sets status 'pending', sends a 'confirm' token mail, and the confirm route
  // flips it to 'active'. signNewsletterToken already supports purpose 'confirm'.
  const attested = input.consent.method === 'admin_attestation' || input.consent.method === 'public_form'
  let status: NewsletterSubscriber['status'] = attested ? 'active' : 'pending'
  if (existing?.status === 'unsubscribed' && !input.allowReactivate && input.source !== 'public_form') {
    status = 'unsubscribed' // never resurrect an opt-out through import or admin add
  }
  if (existing?.status === 'bounced') status = 'bounced'
  if (existing?.status === 'active' && status === 'pending') status = 'active'

  const sub: NewsletterSubscriber = {
    id,
    email,
    telegramId: existing?.telegramId ?? null,
    telegramReachable: existing?.telegramReachable,
    userId: input.userId ?? existing?.userId ?? null,
    name: input.name ?? existing?.name ?? null,
    locale: input.locale || existing?.locale || list.defaultLocale || 'en',
    status,
    listIds: status === 'unsubscribed' ? existing?.listIds ?? [] : addList(existing?.listIds, list.id),
    source: existing?.source ?? input.source,
    consent: status === 'active' && existing?.status !== 'active' ? input.consent : existing?.consent ?? input.consent,
    confirmedAt: status === 'active' ? existing?.confirmedAt ?? now : existing?.confirmedAt ?? null,
    unsubscribedAt: status === 'active' ? null : existing?.unsubscribedAt ?? null,
    bounceCount: existing?.bounceCount ?? 0,
    createdAt: existing?.createdAt ?? now,
    updatedAt: now,
  }
  const saved = await store.saveSubscriber(sub)
  const unsubscribeToken = signNewsletterToken({ subscriberId: id, listId: list.id, purpose: 'unsubscribe' }, ctx.secret)
  return {
    subscriber: saved,
    created: !existing,
    unsubscribeToken,
    listUnsubscribeHeaders: buildListUnsubscribeHeaders(buildUnsubscribeUrl(ctx.baseUrl, unsubscribeToken, sub.locale)),
  }
}

export async function subscribeTelegram(
  store: NewsletterStore,
  input: { telegramId: string; listSlug: string; locale: string; userId?: string | null },
  now = new Date(),
): Promise<{ subscriber: NewsletterSubscriber; already: boolean }> {
  const list = await getListBySlug(store, input.listSlug)
  if (!list || !list.enabled) throw new NewsletterError('unknown_list')
  const id = telegramSubscriberId(input.telegramId)
  const existing = await store.getSubscriber(id)
  const already = existing?.status === 'active' && existing.listIds.includes(list.id) && existing.telegramReachable !== false
  const iso = now.toISOString()
  const sub: NewsletterSubscriber = {
    id,
    email: null,
    telegramId: String(input.telegramId),
    telegramReachable: true,
    userId: input.userId ?? existing?.userId ?? null,
    locale: input.locale || existing?.locale || 'en',
    status: 'active', // explicit /news command = consent
    listIds: addList(existing?.listIds, list.id),
    source: existing?.source ?? 'telegram_bot',
    consent: existing?.status === 'active' ? existing.consent : { method: 'telegram_command', at: iso },
    confirmedAt: existing?.confirmedAt ?? iso,
    unsubscribedAt: null,
    bounceCount: 0,
    createdAt: existing?.createdAt ?? iso,
    updatedAt: iso,
  }
  return { subscriber: await store.saveSubscriber(sub), already }
}

export async function unsubscribeTelegram(
  store: NewsletterStore,
  telegramId: string,
  now = new Date(),
): Promise<boolean> {
  const existing = await store.getSubscriber(telegramSubscriberId(telegramId))
  if (!existing || existing.status === 'unsubscribed') return false
  await store.saveSubscriber({ ...existing, status: 'unsubscribed', unsubscribedAt: now.toISOString(), updatedAt: now.toISOString() })
  return true
}

/**
 * Apply an unsubscribe token. List token: drop that list (status 'unsubscribed' when none left).
 * '*' token: unsubscribe from everything. Idempotent.
 */
export async function unsubscribeByToken(
  store: NewsletterStore,
  token: string,
  secret: string,
  now = new Date(),
): Promise<{ ok: boolean; subscriber?: NewsletterSubscriber }> {
  const payload = verifyNewsletterToken(token, secret, 'unsubscribe', now.getTime())
  if (!payload) return { ok: false }
  const sub = await store.getSubscriber(payload.s)
  if (!sub) return { ok: true }
  const listIds = payload.l === '*' ? [] : (sub.listIds ?? []).filter((l) => l !== payload.l)
  const iso = now.toISOString()
  const next: NewsletterSubscriber = {
    ...sub,
    listIds,
    status: listIds.length === 0 ? 'unsubscribed' : sub.status,
    unsubscribedAt: listIds.length === 0 ? iso : sub.unsubscribedAt ?? null,
    updatedAt: iso,
  }
  return { ok: true, subscriber: await store.saveSubscriber(next) }
}

export interface CsvImportResult {
  created: number
  updated: number
  invalid: number
  keptUnsubscribed: number
  duplicates: number
  pending: number
}

/**
 * CSV import. Columns detected from a header row (email, locale/language, name); without a header
 * the first column is the email. consentAttested=false imports as 'pending' (never mailed).
 */
export async function importSubscribersCsv(
  store: NewsletterStore,
  input: { csv: string; listSlug: string; defaultLocale: string; consentAttested: boolean; attestedBy: string; note?: string },
  ctx: { secret: string; baseUrl: string; now?: Date },
): Promise<CsvImportResult> {
  const rows = parseCsv(input.csv)
  const res: CsvImportResult = { created: 0, updated: 0, invalid: 0, keptUnsubscribed: 0, duplicates: 0, pending: 0 }
  if (rows.length === 0) return res
  const header = rows[0].map((h) => h.trim().toLowerCase())
  const hasHeader = header.includes('email') || header.includes('e-mail')
  const emailIdx = hasHeader ? Math.max(header.indexOf('email'), header.indexOf('e-mail')) : 0
  const localeIdx = hasHeader ? header.findIndex((h) => h === 'locale' || h === 'language' || h === 'lang') : -1
  const nameIdx = hasHeader ? header.findIndex((h) => h === 'name' || h === 'full name') : -1
  const seen = new Set<string>()
  const at = (ctx.now ?? new Date()).toISOString()
  for (const row of hasHeader ? rows.slice(1) : rows) {
    const email = normalizeEmail(row[emailIdx])
    if (!email) { res.invalid++; continue }
    if (seen.has(email)) { res.duplicates++; continue }
    seen.add(email)
    const consent: ConsentRecord = input.consentAttested
      ? { method: 'admin_attestation', at, attestedBy: input.attestedBy, note: input.note ?? 'csv import' }
      : { method: 'none', at, attestedBy: input.attestedBy, note: 'csv import without attestation' }
    const r = await subscribeEmail(
      store,
      {
        email,
        listSlug: input.listSlug,
        locale: (localeIdx >= 0 && row[localeIdx]?.trim().toLowerCase()) || input.defaultLocale,
        name: nameIdx >= 0 ? row[nameIdx]?.trim() || null : null,
        source: 'csv_import',
        consent,
      },
      ctx,
    )
    if (r.subscriber.status === 'unsubscribed') res.keptUnsubscribed++
    else if (r.subscriber.status === 'pending') res.pending++
    if (r.created) res.created++
    else res.updated++
  }
  return res
}

export function subscribersToCsv(rows: NewsletterSubscriber[]): string {
  const head = ['email', 'telegramId', 'locale', 'status', 'lists', 'source', 'consentMethod', 'consentAt', 'createdAt']
  const lines = rows.map((s) =>
    [s.email, s.telegramId, s.locale, s.status, (s.listIds ?? []).join('|'), s.source, s.consent?.method, s.consent?.at, s.createdAt]
      .map(toCsvCell)
      .join(','),
  )
  return [head.join(','), ...lines].join('\n') + '\n'
}
