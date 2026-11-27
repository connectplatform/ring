/**
 * @jest-environment node
 *
 * Replies go out through the thread's own channel SMTP, never the platform primary
 * for member threads.
 */
jest.mock('server-only', () => ({}))

const channels: Record<string, any> = {}
jest.mock('@/features/email-crm/pipeline/imap/config', () => ({
  resolveChannelById: async (id: string | null | undefined) => (id ? channels[id] ?? null : null),
  getPrimaryEmailConfig: () => ({ smtp: primarySmtp }),
}))
jest.mock('@/features/email-crm/lib/host-guard', () => ({
  assertMailHostAllowed: jest.fn(async () => undefined),
}))

import { MemberSmtpUnavailableError, selectReplySmtp } from '@/features/email-crm/lib/send-channel'

const primarySmtp = { host: 'smtp.platform.test', port: 587, secure: false, auth: { user: 'p', pass: 'pp' }, from: 'p@x' }

function channel(id: string, ownerUserId: string | null, host: string, pass = 'secret') {
  return {
    id,
    name: id,
    flow: 'standard',
    ownerUserId,
    config: { smtp: { host, port: 587, secure: false, auth: { user: id, pass }, from: `${id}@x` } },
  } as any
}

describe('selectReplySmtp', () => {
  it('member thread uses its own channel SMTP', () => {
    const ch = channel('ch-a', 'user-a', 'smtp.member-a.test')
    const r = selectReplySmtp({ thread: { ownerUserId: 'user-a', channelId: 'ch-a' }, channel: ch, primary: () => primarySmtp })
    expect(r.smtp.host).toBe('smtp.member-a.test')
    expect(r.channelId).toBe('ch-a')
  })

  it('member thread never falls back to the platform primary', () => {
    const primary = jest.fn(() => primarySmtp)
    expect(() => selectReplySmtp({ thread: { ownerUserId: 'user-a', channelId: 'gone' }, channel: null, primary })).toThrow(
      MemberSmtpUnavailableError,
    )
    expect(() =>
      selectReplySmtp({
        thread: { ownerUserId: 'user-a', channelId: 'ch-b' },
        channel: channel('ch-b', 'user-b', 'smtp.member-b.test'),
        primary,
      }),
    ).toThrow(MemberSmtpUnavailableError)
    expect(() =>
      selectReplySmtp({
        thread: { ownerUserId: 'user-a', channelId: 'ch-a' },
        channel: channel('ch-a', 'user-a', 'smtp.member-a.test', ''),
        primary,
      }),
    ).toThrow(MemberSmtpUnavailableError)
    expect(primary).not.toHaveBeenCalled()
  })

  it('platform thread uses its channel, else the primary, never a member mailbox', () => {
    const viaChannel = selectReplySmtp({
      thread: { ownerUserId: null, channelId: 'sales' },
      channel: channel('sales', null, 'smtp.sales.test'),
      primary: () => primarySmtp,
    })
    expect(viaChannel.smtp.host).toBe('smtp.sales.test')
    const fallback = selectReplySmtp({ thread: { channelId: null }, channel: null, primary: () => primarySmtp })
    expect(fallback.smtp.host).toBe(primarySmtp.host)
    const borrowed = selectReplySmtp({
      thread: { ownerUserId: null, channelId: 'ch-a' },
      channel: channel('ch-a', 'user-a', 'smtp.member-a.test'),
      primary: () => primarySmtp,
    })
    expect(borrowed.smtp.host).toBe(primarySmtp.host)
  })
})

describe('resolveReplySmtp (send path)', () => {
  beforeAll(() => {
    channels['ch-a'] = channel('ch-a', 'user-a', 'smtp.member-a.test')
    channels['sales'] = channel('sales', null, 'smtp.sales.test')
  })

  it('resolves the thread channel, not the requested or primary one', async () => {
    jest.isolateModules(() => {})
    const { resolveReplySmtp } = await import('@/features/email-crm/services/email-send-orchestrator')
    const { assertMailHostAllowed } = await import('@/features/email-crm/lib/host-guard')
    const smtp = await resolveReplySmtp({ ownerUserId: 'user-a', channelId: 'ch-a' }, 'sales')
    expect(smtp.host).toBe('smtp.member-a.test')
    expect(assertMailHostAllowed).toHaveBeenCalledWith('smtp.member-a.test', 587, 'smtp')
    const platform = await resolveReplySmtp({ ownerUserId: null, channelId: 'sales' })
    expect(platform.host).toBe('smtp.sales.test')
    await expect(resolveReplySmtp({ ownerUserId: 'user-a', channelId: 'missing' })).rejects.toThrow(
      MemberSmtpUnavailableError,
    )
  })
})
