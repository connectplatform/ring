import { NextResponse } from 'next/server'
import { getRingSeoBranding, getSiteBaseUrl } from '@/lib/ring-config-core'

/**
 * Thin Agent Handshake discovery → /llms.txt (docs agent index).
 * Origin and brand follow robots.txt / sitemap.xml clone SSOT.
 * @see https://agenthandshake.dev/spec (MODE1 content endpoint)
 */
export async function GET() {
  const origin = getSiteBaseUrl()
  const branding = getRingSeoBranding()
  const body = {
    schema_version: '1.0',
    name: branding.siteName,
    description: `${branding.siteName} docs — markdown twins and NODUS JSON for agents.`,
    endpoints: {
      content: `${origin}/llms.txt`,
      documentation: `${origin}/docs`,
      sitemap: `${origin}/sitemap.xml`,
    },
    content_types: ['text/markdown', 'application/json', 'text/plain'],
  }

  return NextResponse.json(body, {
    status: 200,
    headers: {
      'Cache-Control': 'public, max-age=3600, stale-while-revalidate=86400',
      'Access-Control-Allow-Origin': '*',
    },
  })
}
