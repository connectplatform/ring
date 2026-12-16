/**
 * Weekly /news digest builder (pure). Produces subject, html, text and Telegram HTML per locale.
 * html/text carry UNSUBSCRIBE_URL_PLACEHOLDER, replaced per recipient by the dispatcher.
 */
import { UNSUBSCRIBE_URL_PLACEHOLDER, type CampaignLocaleContent } from '../types'
import { escapeHtml } from './email-utils'
import { fill, getNewsletterCopy } from './newsletter-copy'

export interface DigestArticle {
  id: string
  title: string
  excerpt?: string | null
  slug: string
  locale?: string | null
  translationGroupId?: string | null
  publishedAt: string
  category?: string | null
}

export function toTime(v: unknown): number | null {
  if (!v) return null
  if (v instanceof Date) return v.getTime()
  if (typeof v === 'string' || typeof v === 'number') {
    const t = new Date(v).getTime()
    return Number.isFinite(t) ? t : null
  }
  if (typeof v === 'object') {
    const o = v as { seconds?: number; _seconds?: number; toDate?: () => Date }
    if (typeof o.toDate === 'function') return o.toDate().getTime()
    const s = o.seconds ?? o._seconds
    if (typeof s === 'number') return s * 1000
  }
  return null
}

/**
 * Pick digest articles for a locale: published in [since, until], native locale first, then
 * English ones whose translation group has no native version. Newest first, max limit.
 */
export function selectDigestArticles(
  all: DigestArticle[],
  opts: { since: Date; until?: Date; locale: string; limit: number; fallbackLocale?: string },
): DigestArticle[] {
  const from = opts.since.getTime()
  const to = (opts.until ?? new Date(8640000000000000)).getTime()
  const fb = opts.fallbackLocale ?? 'en'
  const inWindow = all.filter((a) => {
    const t = toTime(a.publishedAt)
    return t !== null && t >= from && t <= to && a.slug && a.title
  })
  const loc = (a: DigestArticle) => a.locale || fb
  const native = inWindow.filter((a) => loc(a) === opts.locale)
  const groups = new Set(native.map((a) => a.translationGroupId || a.id))
  const fallback =
    opts.locale === fb ? [] : inWindow.filter((a) => loc(a) === fb && !groups.has(a.translationGroupId || a.id))
  return [...native, ...fallback]
    .sort((a, b) => (toTime(b.publishedAt) ?? 0) - (toTime(a.publishedAt) ?? 0))
    .slice(0, opts.limit)
}

export function articleUrl(baseUrl: string, locale: string, a: DigestArticle): string {
  return baseUrl.replace(/\/$/, '') + '/' + (a.locale || locale) + '/news/' + encodeURIComponent(a.slug)
}

function truncate(s: string, n: number): string {
  const t = String(s || '').replace(/\s+/g, ' ').trim()
  return t.length > n ? t.slice(0, n - 1).trimEnd() + '…' : t
}

export function buildWeeklyDigestContent(input: {
  articles: DigestArticle[]
  locale: string
  baseUrl: string
  siteName: string
  periodEnd: Date
  lookbackDays: number
}): CampaignLocaleContent {
  const copy = getNewsletterCopy(input.locale)
  const date = input.periodEnd.toISOString().slice(0, 10)
  const vars = { siteName: input.siteName, date, days: input.lookbackDays }
  const subject = fill(copy.digest.subject, vars)
  const heading = fill(copy.digest.heading, vars)
  const intro = fill(copy.digest.intro, vars)
  const items = input.articles.map((a) => ({
    title: truncate(a.title, 160),
    excerpt: truncate(a.excerpt || '', 280),
    url: articleUrl(input.baseUrl, input.locale, a),
  }))

  const htmlItems = items
    .map(
      (i) =>
        '<tr><td style="padding:12px 0;border-bottom:1px solid #eee">' +
        '<a href="' + escapeHtml(i.url) + '" style="font-size:17px;font-weight:600;color:#111;text-decoration:none">' + escapeHtml(i.title) + '</a>' +
        (i.excerpt ? '<p style="margin:6px 0 0;color:#444;font-size:14px;line-height:1.5">' + escapeHtml(i.excerpt) + '</p>' : '') +
        '<p style="margin:6px 0 0"><a href="' + escapeHtml(i.url) + '" style="color:#2563eb;font-size:14px">' + escapeHtml(copy.digest.readMore) + ' →</a></p>' +
        '</td></tr>',
    )
    .join('')
  const html =
    '<!doctype html><html lang="' + escapeHtml(input.locale) + '"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>' +
    escapeHtml(subject) + '</title></head><body style="margin:0;background:#f6f6f6;font-family:Arial,Helvetica,sans-serif">' +
    '<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:24px">' +
    '<table role="presentation" width="600" cellpadding="0" cellspacing="0" style="max-width:600px;background:#fff;border-radius:8px;padding:24px">' +
    '<tr><td><h1 style="margin:0 0 8px;font-size:22px;color:#111">' + escapeHtml(heading) + '</h1>' +
    '<p style="margin:0 0 12px;color:#555;font-size:14px">' + escapeHtml(intro) + '</p></td></tr>' +
    htmlItems +
    '<tr><td style="padding-top:20px;color:#888;font-size:12px;line-height:1.5">' + escapeHtml(fill(copy.digest.footer, vars)) +
    ' <a href="' + UNSUBSCRIBE_URL_PLACEHOLDER + '" style="color:#888">' + escapeHtml(copy.digest.unsubscribe) + '</a></td></tr>' +
    '</table></td></tr></table></body></html>'

  const text = [
    heading,
    intro,
    '',
    ...items.flatMap((i) => [i.title, ...(i.excerpt ? [i.excerpt] : []), i.url, '']),
    fill(copy.digest.footer, vars),
    copy.digest.unsubscribe + ': ' + UNSUBSCRIBE_URL_PLACEHOLDER,
  ].join('\n')

  const telegramHtml = [
    '<b>' + escapeTelegram(fill(copy.digest.telegramHeading, vars)) + '</b>',
    '',
    ...items.map((i, n) => n + 1 + '. <a href="' + escapeTelegram(i.url) + '">' + escapeTelegram(i.title) + '</a>'),
    '',
    escapeTelegram('/stop_news'),
  ].join('\n')

  return { subject, html, text, telegramHtml }
}

/** Telegram HTML parse_mode escaping (&, <, > and quotes inside attributes). */
export function escapeTelegram(s: string): string {
  return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
}

/** Split Telegram text at line boundaries to stay under the 4096 char limit. */
export function splitTelegramText(text: string, max = 4000): string[] {
  if (text.length <= max) return [text]
  const out: string[] = []
  let cur = ''
  for (const line of text.split('\n')) {
    if ((cur + '\n' + line).length > max && cur) { out.push(cur); cur = line }
    else cur = cur ? cur + '\n' + line : line
  }
  if (cur) out.push(cur)
  return out
}

/** Simple admin-authored body (plain text paragraphs) to email html/text with unsubscribe footer. */
export function renderPlainCampaign(input: { subject: string; body: string; locale: string; siteName: string }): CampaignLocaleContent {
  const copy = getNewsletterCopy(input.locale)
  const paras = String(input.body || '').split(/\n{2,}/).map((p) => p.trim()).filter(Boolean)
  const linkify = (s: string) => escapeHtml(s).replace(/(https?:\/\/[^\s<]+)/g, '<a href="$1">$1</a>').replace(/\n/g, '<br>')
  const html =
    '<!doctype html><html lang="' + escapeHtml(input.locale) + '"><head><meta charset="utf-8"><title>' + escapeHtml(input.subject) +
    '</title></head><body style="font-family:Arial,Helvetica,sans-serif;max-width:600px;margin:0 auto;padding:24px;color:#111">' +
    paras.map((p) => '<p style="font-size:15px;line-height:1.6">' + linkify(p) + '</p>').join('') +
    '<p style="color:#888;font-size:12px;margin-top:24px">' + escapeHtml(fill(copy.digest.footer, { siteName: input.siteName })) +
    ' <a href="' + UNSUBSCRIBE_URL_PLACEHOLDER + '" style="color:#888">' + escapeHtml(copy.digest.unsubscribe) + '</a></p></body></html>'
  const text = paras.join('\n\n') + '\n\n' + copy.digest.unsubscribe + ': ' + UNSUBSCRIBE_URL_PLACEHOLDER
  const telegramHtml = '<b>' + escapeTelegram(input.subject) + '</b>\n\n' + paras.map(escapeTelegram).join('\n\n')
  return { subject: input.subject, html, text, telegramHtml }
}
