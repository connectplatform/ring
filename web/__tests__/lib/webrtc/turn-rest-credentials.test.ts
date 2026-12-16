import { describe, it, expect } from '@jest/globals'
import {
  DEFAULT_TURN_TTL_SECONDS,
  MAX_TURN_TTL_SECONDS,
  MIN_TURN_TTL_SECONDS,
  buildTurnRestCredential,
  buildTurnRestUsername,
  mintTurnRestCredentials,
  parseIceUrlList,
  parseTurnTtlSeconds,
  resolveTurnUrls,
} from '@/lib/webrtc/turn-rest-credentials'

describe('parseTurnTtlSeconds', () => {
  it('defaults to 600 when unset or invalid', () => {
    expect(parseTurnTtlSeconds(undefined)).toBe(DEFAULT_TURN_TTL_SECONDS)
    expect(parseTurnTtlSeconds('')).toBe(DEFAULT_TURN_TTL_SECONDS)
    expect(parseTurnTtlSeconds('nope')).toBe(DEFAULT_TURN_TTL_SECONDS)
  })

  it('clamps to 60..3600', () => {
    expect(parseTurnTtlSeconds('10')).toBe(MIN_TURN_TTL_SECONDS)
    expect(parseTurnTtlSeconds('99999')).toBe(MAX_TURN_TTL_SECONDS)
    expect(parseTurnTtlSeconds('900')).toBe(900)
  })
})

describe('parseIceUrlList / resolveTurnUrls', () => {
  it('splits commas and whitespace and de-duplicates', () => {
    expect(parseIceUrlList('turn:a:3478, turn:b:3478 turn:a:3478')).toEqual([
      'turn:a:3478',
      'turn:b:3478',
    ])
  })

  it('merges WEBRTC_TURN_URLS then WEBRTC_TURN_URL', () => {
    expect(resolveTurnUrls('turn:a:3478,turn:b:3478', 'turn:a:3478')).toEqual([
      'turn:a:3478',
      'turn:b:3478',
    ])
    expect(resolveTurnUrls(undefined, 'turn:only:3478')).toEqual(['turn:only:3478'])
  })
})

describe('TURN REST HMAC-SHA1 credential builder', () => {
  // Frozen vector: HMAC-SHA1("test-secret", "1700000000:user-1") as base64
  const secret = 'test-secret'
  const userId = 'user-1'
  const expiryUnix = 1_700_000_000
  const username = '1700000000:user-1'
  const credential = 'HcBAu/wxU05xBRroXBmdx9PMA5E='

  it('builds expiry:userId usernames', () => {
    expect(buildTurnRestUsername(expiryUnix, userId)).toBe(username)
  })

  it('matches the frozen HMAC-SHA1 vector', () => {
    expect(buildTurnRestCredential(secret, username)).toBe(credential)
  })

  it('mints username, credential, ttl and expiry from a fixed now', () => {
    const minted = mintTurnRestCredentials({
      secret,
      userId,
      ttlSeconds: 600,
      nowMs: expiryUnix * 1000 - 600_000,
    })
    expect(minted).toEqual({
      username,
      credential,
      ttl: 600,
      expiryUnix,
    })
  })
})
