import {
  assertMailHostAllowed,
  assertMailHostShape,
  MailHostRejectedError,
} from '@/features/email-crm/lib/host-guard'

const publicLookup = async () => [{ address: '93.184.216.34', family: 4 }]

function code(fn: () => unknown): string | null {
  try {
    fn()
    return null
  } catch (err) {
    return err instanceof MailHostRejectedError ? err.code : 'other'
  }
}

async function codeAsync(p: Promise<unknown>): Promise<string | null> {
  try {
    await p
    return null
  } catch (err) {
    return err instanceof MailHostRejectedError ? err.code : 'other'
  }
}

describe('mail host SSRF guard', () => {
  it('accepts public mail hosts on mail ports', async () => {
    expect(assertMailHostShape('imap.gmail.com', 993, 'imap')).toBe('imap.gmail.com')
    expect(assertMailHostShape('smtp.gmail.com', 587, 'smtp')).toBe('smtp.gmail.com')
    await expect(assertMailHostAllowed('imap.example.com', 993, 'imap', { lookup: publicLookup })).resolves.toBeUndefined()
  })

  it('blocks loopback, private, link-local and metadata IPs', () => {
    for (const ip of ['127.0.0.1', '10.0.0.5', '192.168.1.10', '172.16.0.1', '169.254.169.254', '::1', '[::1]', '0.0.0.0']) {
      expect(code(() => assertMailHostShape(ip, 993, 'imap'))).toBe('private')
    }
  })

  it('blocks cluster-internal and single-label names', () => {
    for (const host of [
      'localhost',
      'postgres',
      'kubernetes.default.svc',
      'ring-web.ringdom.svc.cluster.local',
      'mail.internal',
      'nas.local',
      'router.lan',
    ]) {
      expect(code(() => assertMailHostShape(host, 993, 'imap'))).toBe('internal')
    }
  })

  it('honours EMAIL_CRM_BLOCKED_HOST_SUFFIXES', () => {
    const prev = process.env.EMAIL_CRM_BLOCKED_HOST_SUFFIXES
    process.env.EMAIL_CRM_BLOCKED_HOST_SUFFIXES = 'ringdom.org'
    try {
      expect(code(() => assertMailHostShape('mail.ringdom.org', 993, 'imap'))).toBe('internal')
    } finally {
      if (prev === undefined) delete process.env.EMAIL_CRM_BLOCKED_HOST_SUFFIXES
      else process.env.EMAIL_CRM_BLOCKED_HOST_SUFFIXES = prev
    }
  })

  it('allows only mail ports', () => {
    expect(code(() => assertMailHostShape('imap.example.com', 22, 'imap'))).toBe('port')
    expect(code(() => assertMailHostShape('imap.example.com', 6379, 'imap'))).toBe('port')
    expect(code(() => assertMailHostShape('smtp.example.com', 25, 'smtp'))).toBe('port')
    expect(code(() => assertMailHostShape('smtp.example.com', 993, 'smtp'))).toBe('port')
  })

  it('rejects names that resolve to private addresses (DNS rebinding)', async () => {
    const privateLookup = async () => [
      { address: '93.184.216.34', family: 4 },
      { address: '10.1.2.3', family: 4 },
    ]
    expect(await codeAsync(assertMailHostAllowed('evil.example.com', 993, 'imap', { lookup: privateLookup }))).toBe(
      'private',
    )
    const failing = async () => {
      throw new Error('ENOTFOUND')
    }
    expect(await codeAsync(assertMailHostAllowed('nx.example.com', 993, 'imap', { lookup: failing }))).toBe('dns')
  })
})
