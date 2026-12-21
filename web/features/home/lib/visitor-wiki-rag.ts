import 'server-only'

import { resolveWikiActor } from '@/features/wiki/resolve-wiki-actor'
import { scoreWikiPages } from '@/features/wiki/search-score'
import type { WikiPage, WikiSearchMatch } from '@/features/wiki/types'
import { TENANT_VAULT } from '@/features/wiki/vault-key'
import * as WikiService from '@/features/wiki/wiki-service'
import {
  VISITOR_KNOWLEDGE_CORPUS,
  type VisitorKnowledgeDoc,
} from '@/features/home/lib/visitor-knowledge-corpus'
import { isVisitorSafeWikiPage } from '@/features/home/lib/visitor-wiki-acl'

export { isVisitorSafeWikiPage }

function corpusAsWikiPages(docs: VisitorKnowledgeDoc[]): WikiPage[] {
  const now = new Date().toISOString()
  return docs.map((doc) => ({
    id: `corpus:${doc.slug}`,
    title: doc.title,
    slug: doc.slug,
    path: 'visitor',
    bodyMarkdown: doc.body,
    vaultKey: TENANT_VAULT,
    kind: 'concept',
    frontmatter: { status: 'published', tags: doc.tags },
    createdBy: 'visitor-corpus',
    updatedBy: 'visitor-corpus',
    createdAt: now,
    updatedAt: now,
  }))
}

function tokenizeUnicode(query: string): string[] {
  return query
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .map((term) => term.trim())
    .filter((term) => term.length >= 2)
}

function scoreCorpusAgainstPages(pages: WikiPage[], query: string): WikiSearchMatch[] {
  const terms = [...new Set(tokenizeUnicode(query))]
  if (terms.length === 0) return []
  const matches: WikiSearchMatch[] = []
  for (const page of pages) {
    const blob = `${page.title} ${page.slug} ${page.bodyMarkdown} ${(page.frontmatter.tags || []).join(' ')}`.toLowerCase()
    const matched = terms.filter((term) => blob.includes(term))
    if (matched.length === 0) continue
    matches.push({
      concept: page.title,
      path: page.path,
      confidence: Math.min(0.95, 0.45 + matched.length * 0.1),
      score: matched.length * 10,
      matched_terms: matched,
      snippet: page.bodyMarkdown.slice(0, 280),
      quick_answers: [],
      related_concepts: [],
      pageId: page.id,
      vaultKey: page.vaultKey,
      slug: page.slug,
    })
  }
  return matches.sort((a, b) => b.score - a.score)
}

function scoreCorpus(query: string): WikiSearchMatch[] {
  const pages = corpusAsWikiPages(VISITOR_KNOWLEDGE_CORPUS)
  const latin = scoreWikiPages(pages, query)
  if (latin.length > 0) return latin

  const matches = scoreCorpusAgainstPages(pages, query)
  if (matches.length > 0) return matches

  // No lexical hit (for example a short greeting): still give overview + getting started.
  return pages.slice(0, 2).map((page) => ({
    concept: page.title,
    path: page.path,
    confidence: 0.4,
    score: 1,
    matched_terms: [],
    snippet: page.bodyMarkdown.slice(0, 280),
    quick_answers: [],
    related_concepts: [],
    pageId: page.id,
    vaultKey: page.vaultKey,
    slug: page.slug,
  }))
}

async function wikiAgentActor() {
  return resolveWikiActor({
    userId: process.env.RING_MCP_SERVICE_USER_ID || 'ring-mcp-service',
    isAgent: true,
  })
}

/**
 * Visitor RAG: ring-mcp-equivalent WikiService search (agent tenant read),
 * then keep only published visitor/public pages. Falls back to the built-in
 * public corpus when wiki is empty or unreachable.
 */
export async function retrieveVisitorKnowledge(
  query: string,
  opts?: { context?: string; limit?: number },
): Promise<{ matches: WikiSearchMatch[]; source: 'wiki' | 'corpus' | 'mixed'; source_pool_size: number }> {
  const limit = opts?.limit ?? 6
  const trimmed = query.trim()
  let wikiMatches: WikiSearchMatch[] = []
  let wikiPool = 0

  if (trimmed) {
    try {
      const actor = await wikiAgentActor()
      const listed = await WikiService.listPages(actor, TENANT_VAULT, { limit: 500 })
      const safePages = listed.filter(isVisitorSafeWikiPage)
      wikiPool = safePages.length
      wikiMatches = scoreWikiPages(safePages, trimmed).slice(0, limit)
      if (wikiMatches.length === 0) {
        wikiMatches = scoreCorpusAgainstPages(safePages, trimmed).slice(0, limit)
      }
    } catch (error) {
      console.warn('[visitor-wiki-rag] wiki search unavailable:', error instanceof Error ? error.message : error)
    }
  }

  const corpusMatches = trimmed ? scoreCorpus(trimmed) : []
  if (wikiMatches.length > 0) {
    const seen = new Set(wikiMatches.map((match) => match.slug))
    const extras = corpusMatches.filter((match) => !seen.has(match.slug)).slice(0, Math.max(0, limit - wikiMatches.length))
    return {
      matches: [...wikiMatches, ...extras].slice(0, limit),
      source: extras.length > 0 ? 'mixed' : 'wiki',
      source_pool_size: wikiPool + VISITOR_KNOWLEDGE_CORPUS.length,
    }
  }

  return {
    matches: corpusMatches.slice(0, limit),
    source: 'corpus',
    source_pool_size: VISITOR_KNOWLEDGE_CORPUS.length,
  }
}

export function formatVisitorKnowledgeContext(
  matches: WikiSearchMatch[],
): string {
  if (matches.length === 0) {
    return 'No matching visitor knowledge pages were found.'
  }
  return matches
    .map((match, index) => {
      const snippet = (match.snippet || '').replace(/\s+/g, ' ').trim()
      return `${index + 1}. ${match.concept} (${match.slug})\n${snippet}`
    })
    .join('\n\n')
}

export async function wikiSearchToolResult(query: string): Promise<{
  tool: 'ring-wiki-search'
  query: string
  matches: Array<{ concept: string; slug: string; snippet: string; score: number }>
  source: string
}> {
  const result = await retrieveVisitorKnowledge(query, { limit: 6 })
  return {
    tool: 'ring-wiki-search',
    query,
    source: result.source,
    matches: result.matches.map((match) => ({
      concept: match.concept,
      slug: match.slug,
      snippet: match.snippet,
      score: match.score,
    })),
  }
}
