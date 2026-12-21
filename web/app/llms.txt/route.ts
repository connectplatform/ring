import { NextResponse } from 'next/server'
import { scanDocsStaticParams } from '@/lib/docs/docs-path'
import { buildDocsLinkPath, buildDocsMarkdownHref } from '@/lib/docs/docs-path-url'
import { getDocTitleFromFile, readDocMatter } from '@/lib/docs/docs-article'
import { resolveDocFilePath } from '@/lib/docs/docs-path'
import {
  getCloneDefaultLocale,
  getRingSeoBranding,
  getSiteBaseUrl,
} from '@/lib/ring-config-core'

/**
 * Industry-aligned /llms.txt — curated Markdown index.
 * Primary links: per-article `.md` twin. Structured NODUS at same path + `/nodus.json`.
 * Origin and brand follow the same clone SSOT as robots.txt and sitemap.xml.
 * @see https://llmstxt.org/
 */
export async function GET() {
  const origin = getSiteBaseUrl()
  const branding = getRingSeoBranding()
  const locale = getCloneDefaultLocale()
  const params = scanDocsStaticParams()

  const lines: string[] = [
    `# ${branding.siteName}`,
    '',
    `> ${branding.siteName} docs for founders, developers, and agents.`,
    '',
    'Human HTML: /docs',
    'Agent prose twin: append `.md` to any docs URL (also `Accept: text/markdown`).',
    'Structured NODUS JSON: append `/nodus.json` to any docs URL.',
    'Discovery: /.well-known/agent.json → this file.',
    `Sitemap: ${origin}/sitemap.xml`,
    '',
    '## Documentation',
    '',
  ]

  const seen = new Set<string>()
  for (const p of params) {
    const slug = p.slug ?? []
    const key = slug.join('/') || 'index'
    if (seen.has(key)) continue
    seen.add(key)

    const { filePath } = resolveDocFilePath(locale, slug)
    let title = slug.length ? slug[slug.length - 1]! : 'Docs home'
    let note = ''
    if (filePath) {
      title = getDocTitleFromFile(filePath, title)
      const matter = readDocMatter(filePath)
      if (matter?.data.description && typeof matter.data.description === 'string') {
        note = matter.data.description.replace(/\s+/g, ' ').slice(0, 120)
      }
    }

    const href = `${origin}${buildDocsMarkdownHref(locale, slug)}`
    const displayPath = buildDocsLinkPath(slug)
    if (note) {
      lines.push(`- [${title}](${href}): ${note}`)
    } else {
      lines.push(`- [${title}](${href}): ${displayPath}`)
    }
  }

  lines.push('')
  lines.push('## Structured NODUS')
  lines.push('')
  lines.push(
    `Append \`/nodus.json\` to any docs path for concept-class JSON (e.g. ${origin}/docs/features/media-conductor/nodus.json).`,
  )
  lines.push('')
  lines.push('## Optional')
  lines.push('')
  lines.push(
    `- [MediaConductor](${origin}${buildDocsMarkdownHref(locale, ['features', 'media-conductor'])}): Docs narration + walkthrough conductors`,
  )
  lines.push(`- [Agent handshake](${origin}/.well-known/agent.json)`)
  lines.push(`- [robots.txt + Content-Signal](${origin}/robots.txt)`)
  lines.push(`- [sitemap.xml](${origin}/sitemap.xml)`)
  lines.push('')

  const body = lines.join('\n')
  return new NextResponse(body, {
    status: 200,
    headers: {
      'Content-Type': 'text/plain; charset=utf-8',
      'Cache-Control': 'public, max-age=300, stale-while-revalidate=86400',
      'Access-Control-Allow-Origin': '*',
      Link: `</llms.txt>; rel="describedby", </.well-known/agent.json>; rel="alternate"`,
    },
  })
}
