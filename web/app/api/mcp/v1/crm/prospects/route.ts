import crypto from 'crypto'
import { withMcpGuard } from '@/app/api/mcp/v1/_lib/guard'
import { mcpError, mcpOk } from '@/app/api/mcp/v1/_lib/respond'
import { queryInt, queryString } from '@/app/api/mcp/v1/_lib/query'
import { getCrmCampaignsStore } from '@/features/crm-campaigns/repositories/store'
import {
  extractHost,
  normalizeOrgKey,
  normalizeUrlKey,
} from '@/features/crm-campaigns/services/csv-importer'
import type { CrmProspect, ProspectKind, ProspectStatus } from '@/features/crm-campaigns/types'
import { checkCrmMcpEnabled, CRM_READ_SCOPED, CRM_WRITE_SCOPED, crmMcpError } from '../_scope'

export const GET = withMcpGuard(async (request) => {
  const disabled = checkCrmMcpEnabled()
  if (disabled) return disabled
  try {
    const limit = Math.min(200, Math.max(1, queryInt(request, 'limit', 50) ?? 50))
    const offset = Math.max(0, queryInt(request, 'offset', 0) ?? 0)
    const { items, total } = await getCrmCampaignsStore().listProspects({
      poolId: queryString(request, 'poolId') || undefined,
      kind: (queryString(request, 'kind') as ProspectKind | undefined) || undefined,
      status: (queryString(request, 'status') as ProspectStatus | undefined) || undefined,
      q: queryString(request, 'q') || undefined,
      limit,
      offset,
    })
    return mcpOk({ items, total, limit, offset })
  } catch (err) {
    return crmMcpError(err)
  }
}, CRM_READ_SCOPED)

export const POST = withMcpGuard(async (request, actor) => {
  const disabled = checkCrmMcpEnabled()
  if (disabled) return disabled
  try {
    const body = (await request.json()) as Partial<CrmProspect>
    const organization = String(body.organization || body.name || '').trim()
    const name = String(body.name || organization).trim()
    const email = body.email?.trim().toLowerCase() || undefined
    if (!organization && !email) {
      return mcpError('organization, name, or email is required', 400)
    }

    const store = getCrmCampaignsStore()
    const poolIds = Array.isArray(body.poolIds) ? [...new Set(body.poolIds.map(String).filter(Boolean))] : []
    const contactFormUrl = body.contactFormUrl?.trim() || undefined
    const website = body.website?.trim() || undefined

    // Idempotent upsert by email -> URL -> org name
    const { items: existingAll } = await store.listProspects({ limit: 5000 })
    const urlKey = normalizeUrlKey(contactFormUrl || website)
    const orgKey = normalizeOrgKey(organization)
    const existing = existingAll.find((p) => {
      if (email && p.email?.toLowerCase() === email) return true
      if (urlKey && (normalizeUrlKey(p.contactFormUrl) === urlKey || normalizeUrlKey(p.website) === urlKey)) return true
      if (orgKey && normalizeOrgKey(p.organization) === orgKey) return true
      return false
    })

    const now = new Date().toISOString()
    if (existing) {
      const mergedPools = [...new Set([...(existing.poolIds || []), ...poolIds])]
      const stageByPool = { ...(existing.stageByPool || {}) }
      for (const pid of mergedPools) {
        if (!stageByPool[pid]) stageByPool[pid] = existing.status
      }
      const updated: CrmProspect = {
        ...existing,
        kind: body.kind === 'person' || body.kind === 'entity' ? body.kind : existing.kind,
        name: name || existing.name,
        organization: organization || existing.organization,
        email: email || existing.email,
        website: website || existing.website,
        contactFormUrl: contactFormUrl || existing.contactFormUrl,
        domain: existing.domain || extractHost(website) || extractHost(contactFormUrl) || extractHost(email),
        poolIds: mergedPools,
        stageByPool,
        notes: body.notes !== undefined ? body.notes?.trim() || undefined : existing.notes,
        updatedAt: now,
      }
      await store.saveProspect(updated)
      return mcpOk({ item: updated, action: 'updated' })
    }

    const stageByPool: Record<string, string> = {}
    for (const pid of poolIds) stageByPool[pid] = 'new'
    const created: CrmProspect = {
      id: `cpro_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`,
      kind: body.kind === 'person' ? 'person' : 'entity',
      status: 'new',
      poolIds,
      stageByPool,
      ownerUserId: actor.scope?.ownerUserId || (actor.email || actor.name || actor.id) || 'mcp-bot',
      name: name || email || 'Unnamed',
      organization: organization || name || email || 'Unnamed',
      email,
      altEmails: [],
      domain: extractHost(website) || extractHost(contactFormUrl) || extractHost(email),
      website,
      contactFormUrl,
      country: body.country?.trim() || undefined,
      tags: Array.isArray(body.tags) ? body.tags.map(String) : [],
      notes: body.notes?.trim() || undefined,
      source: 'mcp',
      totalMessages: 0,
      createdAt: now,
      updatedAt: now,
    }
    await store.saveProspect(created)
    return mcpOk({ item: created, action: 'created' }, 201)
  } catch (err) {
    return crmMcpError(err)
  }
}, CRM_WRITE_SCOPED)
