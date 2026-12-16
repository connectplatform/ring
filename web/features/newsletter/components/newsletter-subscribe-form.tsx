import 'server-only'
import React from 'react'
import { getNewsletterConfig } from '../lib/newsletter-runtime-config'
import { getNewsletterCopy } from '../lib/newsletter-copy'

/**
 * Progressive-enhancement subscribe widget: a plain HTML form POST (works without JS).
 * The API answers with a 303 back to returnTo?newsletter=<status>. Renders nothing when the
 * clone has newsletter off.
 */
export function NewsletterSubscribeForm({
  locale,
  returnTo,
  status,
  listSlug,
  telegramBotUsername,
}: {
  locale: string
  returnTo: string
  status?: string | null
  listSlug?: string
  telegramBotUsername?: string | null
}) {
  const config = getNewsletterConfig()
  if (!config.enabled) return null
  const copy = getNewsletterCopy(locale)
  const list = listSlug || config.defaultListSlug
  const note =
    status === 'subscribed' ? copy.widget.success : status === 'invalid' || status === 'error' || status === 'limited' ? copy.widget.error : null
  return (
    <section id="newsletter" aria-labelledby="newsletter-title" className="my-8 rounded-lg border border-border bg-card p-5">
      <h2 id="newsletter-title" className="text-lg font-semibold">{copy.widget.title}</h2>
      <p className="mt-1 text-sm text-muted-foreground">{copy.widget.description}</p>
      <form method="post" action="/api/newsletter/subscribe" className="mt-3 flex flex-col gap-2 sm:flex-row">
        <input type="hidden" name="locale" value={locale} />
        <input type="hidden" name="list" value={list} />
        <input type="hidden" name="returnTo" value={returnTo + '#newsletter'} />
        <div aria-hidden="true" style={{ position: 'absolute', left: '-10000px' }}>
          <label>
            Website
            <input type="text" name="website" tabIndex={-1} autoComplete="off" defaultValue="" />
          </label>
        </div>
        <label className="sr-only" htmlFor="newsletter-email">{copy.widget.emailLabel}</label>
        <input
          id="newsletter-email"
          type="email"
          name="email"
          required
          maxLength={254}
          autoComplete="email"
          placeholder={copy.widget.emailPlaceholder}
          className="flex-1 rounded-md border border-border bg-background px-3 py-2 text-sm"
        />
        <button type="submit" className="rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground">
          {copy.widget.submit}
        </button>
      </form>
      {note && <p role="status" className="mt-2 text-sm">{note}</p>}
      {config.telegram.enabled && telegramBotUsername && (
        <p className="mt-2 text-sm text-muted-foreground">
          <a className="underline" href={'https://t.me/' + telegramBotUsername.replace(/^@/, '') + '?start=news'} rel="noopener noreferrer" target="_blank">
            {copy.widget.telegram}
          </a>
        </p>
      )}
    </section>
  )
}
