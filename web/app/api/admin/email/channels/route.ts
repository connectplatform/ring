import { NextRequest, NextResponse, connection } from 'next/server'
import { requireCrmScope } from '@/features/email-crm/lib/admin-auth'
import { channelErrorResponse, crmAuthErrorResponse } from '@/features/email-crm/lib/crm-route-helpers'
import { loadCrmChannels, validateCrmChannels } from '@/features/email-crm/pipeline/imap/config'
import {
  CrmChannelService,
  maxChannelsPerMember,
  memberChannelsEnabled,
  toPublicMemberChannel,
} from '@/features/email-crm/services/crm-channel-service'

/**
 * GET /api/admin/email/channels: channel status, never secrets.
 * Platform admin: ring-config channels + every member channel.
 * Member: own member channels.
 */
export async function GET() {
  await connection()
  const authResult = await requireCrmScope()
  if ('error' in authResult) return crmAuthErrorResponse(authResult)

  const ownerUserId = authResult.scope.kind === 'owner' ? authResult.scope.ownerUserId : undefined
  const memberChannels = (await CrmChannelService.list(ownerUserId ? { ownerUserId } : {})).map((r) =>
    toPublicMemberChannel(r.id, r),
  )

  if (!authResult.isPlatformAdmin) {
    return NextResponse.json({
      channels: [],
      memberChannels,
      limits: { maxChannels: maxChannelsPerMember() },
    })
  }

  const channels = loadCrmChannels()
  const validation = validateCrmChannels(channels)
  return NextResponse.json({
    channels: channels.map((ch) => ({
      id: ch.id,
      name: ch.name,
      flow: ch.flow,
      mailbox: ch.config.mailbox,
      imapHost: ch.config.host,
      imapUser: ch.config.user,
      smtpHost: ch.config.smtp.host,
      smtpUser: ch.config.smtp.auth.user,
      hasImapPassword: Boolean(ch.config.password),
      hasSmtpPassword: Boolean(ch.config.smtp.auth.pass),
    })),
    memberChannels,
    validation,
    memberChannelsEnabled: memberChannelsEnabled(),
  })
}

/**
 * POST /api/admin/email/channels: connect a member mailbox.
 * Members create for themselves. Platform admins must name an entitled ownerUserId.
 */
export async function POST(req: NextRequest) {
  await connection()
  const authResult = await requireCrmScope()
  if ('error' in authResult) return crmAuthErrorResponse(authResult)
  if (!memberChannelsEnabled()) {
    return NextResponse.json({ error: 'AI CRM is not enabled on this platform', code: 'feature_disabled' }, { status: 503 })
  }

  const body = await req.json().catch(() => null)
  if (!body || typeof body !== 'object') {
    return NextResponse.json({ error: 'Invalid body' }, { status: 400 })
  }

  let ownerUserId: string
  if (authResult.scope.kind === 'owner') {
    ownerUserId = authResult.scope.ownerUserId
  } else {
    ownerUserId = typeof body.ownerUserId === 'string' ? body.ownerUserId : ''
    if (!ownerUserId) {
      return NextResponse.json({ error: 'ownerUserId required' }, { status: 400 })
    }
    const { getMembershipEntitlementByUserId } = await import(
      '@/features/membership/services/membership-entitlement'
    )
    if (!(await getMembershipEntitlementByUserId(ownerUserId)).entitled) {
      return NextResponse.json({ error: 'Owner has no active membership', code: 'membership_required' }, { status: 409 })
    }
  }

  try {
    const created = await CrmChannelService.create(ownerUserId, {
      name: body.name,
      flow: body.flow,
      imap: body.imap,
      smtp: body.smtp,
      ai: body.ai,
    })
    return NextResponse.json({ channel: toPublicMemberChannel(created.id, created) }, { status: 201 })
  } catch (err) {
    return channelErrorResponse(err)
  }
}
