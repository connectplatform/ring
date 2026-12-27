/**
 * Linkless 1:1 outreach guardrails (TypeScript port of send_offer.py checks).
 * Protects cold 1:1 deliverability and Ring style rules.
 */
import type { GuardrailIssue, GuardrailReport } from '../types'

export interface GuardrailInput {
  recipientEmail?: string
  subject: string
  body: string
  linklessHtml?: boolean
}

const URL_RE = /https?:\/\/[^\s<>"]+/i
const WWW_RE = /\bwww\.[a-z0-9-]+\.[a-z]{2,}/i
const HTML_LINK_RE = /<a\b[^>]*>/i
const BIO_LINE_RE = /(^|\n)\s*Bio:/i
const EM_EN_DASH_RE = /[\u2013\u2014]/

export function checkLinklessGuardrails(input: GuardrailInput): GuardrailReport {
  const errors: GuardrailIssue[] = []
  const warnings: GuardrailIssue[] = []
  const linkless = input.linklessHtml !== false

  const recipient = (input.recipientEmail || '').trim()
  if (!recipient) {
    errors.push({
      code: 'missing_recipient',
      severity: 'error',
      message: 'Recipient email is required before sending.',
    })
  } else if (recipient.includes(',') || recipient.includes(';')) {
    errors.push({
      code: 'multiple_recipients',
      severity: 'error',
      message: '1:1 outreach allows only a single recipient email per message.',
      match: recipient,
    })
  }

  const subject = (input.subject || '').trim()
  if (!subject) {
    errors.push({
      code: 'missing_subject',
      severity: 'error',
      message: 'Subject is required.',
    })
  }

  const body = (input.body || '').trim()
  if (!body) {
    errors.push({
      code: 'missing_body',
      severity: 'error',
      message: 'Body is required.',
    })
  }

  const combined = `${subject}\n${body}`

  if (linkless) {
    const urlMatch = combined.match(URL_RE)
    if (urlMatch) {
      warnings.push({
        code: 'contains_url',
        severity: 'warning',
        message: 'Contains http:// or https:// URL while linkless mode is enabled.',
        match: urlMatch[0],
      })
    }
    const wwwMatch = combined.match(WWW_RE)
    if (wwwMatch) {
      warnings.push({
        code: 'contains_www',
        severity: 'warning',
        message: 'Contains www. link while linkless mode is enabled.',
        match: wwwMatch[0],
      })
    }
    const aMatch = body.match(HTML_LINK_RE)
    if (aMatch) {
      warnings.push({
        code: 'contains_html_link',
        severity: 'warning',
        message: 'Contains raw HTML <a> tag while linkless mode is enabled.',
        match: aMatch[0],
      })
    }
    const bioMatch = body.match(BIO_LINE_RE)
    if (bioMatch) {
      warnings.push({
        code: 'contains_bio_line',
        severity: 'warning',
        message: 'Contains "Bio:" signature block (avoid on cold 1:1 linkless outreach).',
        match: 'Bio:',
      })
    }
  }

  const dashMatch = combined.match(EM_EN_DASH_RE)
  if (dashMatch) {
    warnings.push({
      code: 'contains_em_en_dash',
      severity: 'warning',
      message: 'Contains em dash or en dash character (replace with comma or hyphen).',
      match: dashMatch[0],
    })
  }

  return {
    ok: errors.length === 0 && warnings.length === 0,
    errors,
    warnings,
  }
}

/**
 * Converts plain text body into minimal linkless HTML (<p> and <br>) with escaped entities.
 */
export function renderLinklessHtml(plainText: string): string {
  const escaped = plainText
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
  const paragraphs = escaped
    .trim()
    .split(/\r?\n\s*\r?\n/)
    .map((p) => `<p>${p.replace(/\r?\n/g, '<br />')}</p>`)
  return paragraphs.join('\n')
}
