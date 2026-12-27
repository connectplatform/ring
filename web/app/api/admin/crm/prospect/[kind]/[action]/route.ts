/**
 * Unified Dec 19 route: POST /api/admin/crm/prospect/[kind]/[action]
 *   kind: 'person' | 'entity'
 *   action: 'add' | 'edit' | 'delete' | 'message'
 * delete sets status='deleted' (soft delete); message logs or creates a draft (never auto-sends).
 */
import crypto from 'crypto'
import { NextRequest, NextResponse } from 'next/server'
import { crmRouteError, requireCrmCampaignsAdmin } from '@/features/crm-campaigns/lib/admin-route'
import { getCrmCampaignsStore } from '@/features/crm-campaigns/repositories/store'
import { extractHost } from '@/features/crm-campaigns/services/csv-importer'
import type {
  CrmProspect,
  CrmProspectMessage,
  MessageChannel,
  ProspectKind,
} from '@/features/crm-campaigns/types'

type RouteCtx = { params: Promise<{ kind: string; action: string }> }

export async function POST(request: NextRequest, context: RouteCtx) {
  const gate = await requireCrmCampaignsAdmin()
  if (!gate.ok) return gate.response!
  try {
    const { kind, action } = await context.params
    if (kind !== 'person' && kind !== 'entity') {
      return NextResponse.json({ error: 'kind must be person or entity' }, { status: 400 })
    }
    if (!['add', 'edit', 'delete', 'message'].includes(action)) {
      return NextResponse.json({ error: 'action must be add, edit, delete, or message' }, { status: 400 })
    }

    const store = getCrmCampaignsStore()
    const body = (await request.json()) as Record<string, unknown>
    const now = new Date().toISOString()

    if (action === 'add') {
      const organization = String(body.organization || body.name || '').trim()
      const name = String(body.name || organization).trim()
      const email = typeof body.email === 'string' && body.email.trim() ? body.email.trim().toLowerCase() : undefined
      if (!organization && !email) {
        return NextResponse.json({ error: 'organization, name, or email is required' }, { status: 400 })
      }
      const website = typeof body.website === 'string' ? body.website.trim() || undefined : undefined
      const contactFormUrl = typeof body.contactFormUrl === 'string' ? body.contactFormUrl.trim() || undefined : undefined
      const poolIds = Array.isArray(body.poolIds) ? [...new Set(body.poolIds.map(String).filter(Boolean))] : []
      const stageByPool: Record<string, string> = {}
      for (const pid of poolIds) stageByPool[pid] = 'new'

      const prospect: CrmProspect = {
        id: `cpro_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`,
        kind: kind as ProspectKind,
        status: 'new',
        poolIds,
        stageByPool,
        linkedEntityId: typeof body.linkedEntityId === 'string' ? body.linkedEntityId.trim() || undefined : undefined,
        ownerUserId: gate.userId,
        name: name || email || 'Unnamed',
        organization: organization || name || email || 'Unnamed',
        role: typeof body.role === 'string' ? body.role.trim() || undefined : undefined,
        email,
        altEmails: [],
        domain: extractHost(website) || extractHost(contactFormUrl) || extractHost(email),
        website,
        contactFormUrl,
        country: typeof body.country === 'string' ? body.country.trim() || undefined : undefined,
        notes: typeof body.notes === 'string' ? body.notes.trim() || undefined : undefined,
        tags: Array.isArray(body.tags) ? body.tags.map(String) : [],
        source: 'admin-ui',
        totalMessages: 0,
        createdAt: now,
        updatedAt: now,
      }
      await store.saveProspect(prospect)
      return NextResponse.json({ item: prospect }, { status: 201 })
    }

    const id = String(body.id || body.prospectId || '').trim()
    if (!id) {
      return NextResponse.json({ error: 'id (or prospectId) is required' }, { status: 400 })
    }
    const existing = await store.getProspect(id)
    if (!existing || existing.status === 'deleted') {
      return NextResponse.json({ error: 'Prospect not found' }, { status: 404 })
    }

    if (action === 'edit') {
      const updated: CrmProspect = {
        ...existing,
        kind: kind as ProspectKind,
        name: typeof body.name === 'string' ? body.name.trim() || existing.name : existing.name,
        organization: typeof body.organization === 'string' ? body.organization.trim() || existing.organization : existing.organization,
        email: typeof body.email === 'string' ? body.email.trim().toLowerCase() || undefined : existing.email,
        website: typeof body.website === 'string' ? body.website.trim() || undefined : existing.website,
        contactFormUrl: typeof body.contactFormUrl === 'string' ? body.contactFormUrl.trim() || undefined : existing.contactFormUrl,
        linkedEntityId: typeof body.linkedEntityId === 'string' ? body.linkedEntityId.trim() || undefined : existing.linkedEntityId,
        notes: typeof body.notes === 'string' ? body.notes.trim() || undefined : existing.notes,
        updatedAt: now,
      }
      await store.saveProspect(updated)
      return NextResponse.json({ item: updated })
    }

    if (action === 'delete') {
      await store.saveProspect({
        ...existing,
        status: 'deleted',
        deletedAt: now,
        deletedBy: gate.adminId,
        updatedAt: now,
      })
      return NextResponse.json({ ok: true, id })
    }

    // action === 'message' (creates draft or logs external outreach; NEVER sends SMTP)
    const deliveryMode = body.deliveryMode === 'draft' ? 'draft' : 'logged'
    const channel: MessageChannel = (
      ['email', 'website_form', 'linkedin', 'x', 'telegram', 'manual'].includes(String(body.channel || ''))
        ? String(body.channel)
        : existing.email
          ? 'email'
          : 'website_form'
    ) as MessageChannel
    const status =
      deliveryMode === 'draft'
        ? 'draft'
        : channel === 'website_form'
          ? 'submitted'
          : body.direction === 'inbound'
            ? 'replied'
            : 'sent'

    const msg: CrmProspectMessage = {
      id: `cmsg_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`,
      prospectId: existing.id,
      poolId: typeof body.poolId === 'string' ? body.poolId : existing.poolIds[0],
      campaignTag: typeof body.campaignTag === 'string' ? body.campaignTag : undefined,
      domain: existing.domain,
      channel,
      direction: body.direction === 'inbound' ? 'inbound' : 'outbound',
      deliveryMode,
      status,
      channelId: typeof body.channelId === 'string' ? body.channelId : undefined,
      recipientEmail: typeof body.recipientEmail === 'string' ? body.recipientEmail.trim().toLowerCase() : existing.email,
      company: existing.organization,
      subject: String(body.subject || `Outreach to ${existing.organization}`).trim(),
      body: String(body.body || '').trim(),
      linklessHtml: body.linklessHtml !== false,
      targetUrl: typeof body.targetUrl === 'string' ? body.targetUrl.trim() || undefined : existing.contactFormUrl,
      notes: typeof body.notes === 'string' ? body.notes.trim() || undefined : undefined,
      sentAt: deliveryMode === 'logged' ? now : undefined,
      createdBy: gate.adminId,
      updatedBy: gate.adminId,
      createdAt: now,
      updatedAt: now,
    }
    await store.saveMessage(msg)

    if (deliveryMode === 'logged') {
      const nextStatus =
        msg.direction === 'inbound'
          ? 'replied'
          : existing.status === 'new' || existing.status === 'prepared'
            ? 'contacted'
            : existing.status
      await store.saveProspect({
        ...existing,
        status: nextStatus,
        lastContactedAt: msg.direction === 'outbound' ? now : existing.lastContactedAt,
        lastRepliedAt: msg.direction === 'inbound' ? now : existing.lastRepliedAt,
        totalMessages: (existing.totalMessages || 0) + 1,
        updatedAt: now,
      })
    }

    return NextResponse.json({ item: msg }, { status: 201 })
  } catch (err) {
    return crmRouteError(err)
  }
}
