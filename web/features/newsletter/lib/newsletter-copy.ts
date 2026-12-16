/**
 * Newsletter copy: locales/<locale>/newsletter.json (en, uk shipped; other locales fall back to en).
 * Clones override with their own whole-file locales/<locale>/newsletter.json (Layer 3).
 */
import en from '@/locales/en/newsletter.json'
import uk from '@/locales/uk/newsletter.json'

export type NewsletterCopy = typeof en

const COPY: Record<string, NewsletterCopy> = { en, uk: uk as NewsletterCopy }

export function getNewsletterCopy(locale: string | null | undefined): NewsletterCopy {
  return COPY[String(locale || 'en')] ?? en
}

export function fill(template: string, vars: Record<string, string | number>): string {
  return String(template).replace(/\{(\w+)\}/g, (m, k) => (k in vars ? String(vars[k]) : m))
}
