import { NextResponse } from 'next/server'
import { DEFAULT_LOCALE, isValidLocale } from '@/lib/locale-config'
import { getEnabledLocales, getSiteBaseUrl } from '@/lib/ring-config-core'
import { withLocalePath } from '@/lib/hreflang'

const CONTENT_SIGNAL = 'search=yes, ai-input=yes, ai-train=yes'

const PRIVATE_PAGE_PREFIXES = ['/admin', '/confidential', '/login', '/account']

function robotsLocales(): string[] {
  const enabled = getEnabledLocales().filter((locale) => isValidLocale(locale))
  return enabled.length > 0 ? enabled : [DEFAULT_LOCALE]
}

/**
 * Publisher AI policy via Content-Signal (contentsignals.org) + standard crawl rules.
 * Sitemap: line does not grant crawl; it only advertises /sitemap.xml.
 * @see https://contentsignals.org/
 */
export async function GET() {
  const origin = getSiteBaseUrl()
  const disallow = [
    'Disallow: /api/',
    ...PRIVATE_PAGE_PREFIXES.flatMap((prefix) =>
      robotsLocales().map((locale) => `Disallow: ${withLocalePath(locale, prefix)}`),
    ),
  ]

  const body = [
    '# Ring Platform robots.txt',
    'User-agent: *',
    'Allow: /',
    ...disallow,
    '',
    `# Content Signals — how automated systems may use fetched bytes`,
    `# search | ai-input | ai-train — see https://contentsignals.org/`,
    `Content-Signal: ${CONTENT_SIGNAL}`,
    '',
    `Sitemap: ${origin}/sitemap.xml`,
    '',
    '# Agent docs index',
    `# See also ${origin}/llms.txt`,
    '',
  ].join('\n')

  return new NextResponse(body, {
    status: 200,
    headers: {
      'Content-Type': 'text/plain; charset=utf-8',
      'Cache-Control': 'public, max-age=3600, stale-while-revalidate=86400',
      'Content-Signal': CONTENT_SIGNAL,
    },
  })
}
