import { assertPublicHttpsUrl } from '@/features/mood-player/lib/import-track-url'

const publicLookup = async () => [{ address: '93.184.216.34', family: 4 }]

async function message(p: Promise<unknown>): Promise<string | null> {
  try {
    await p
    return null
  } catch (err) {
    return err instanceof Error ? err.message : 'other'
  }
}

describe('mood track URL guard', () => {
  it('accepts a public https host', async () => {
    const url = await assertPublicHttpsUrl('https://cdn.example.com/track.mp3', publicLookup)
    expect(url.hostname).toBe('cdn.example.com')
  })

  it('rejects http, file, userinfo, and private addresses', async () => {
    expect(await message(assertPublicHttpsUrl('http://cdn.example.com/a.mp3', publicLookup))).toMatch(/HTTPS/)
    expect(await message(assertPublicHttpsUrl('file:///tmp/a.mp3', publicLookup))).toMatch(/HTTPS/)
    expect(await message(assertPublicHttpsUrl('https://user:pass@cdn.example.com/a.mp3', publicLookup))).toMatch(/userinfo/)
    expect(await message(assertPublicHttpsUrl('https://127.0.0.1/a.mp3', publicLookup))).toMatch(/Private/)
    expect(await message(assertPublicHttpsUrl('https://169.254.169.254/latest', publicLookup))).toMatch(/Private/)
    expect(
      await message(
        assertPublicHttpsUrl('https://cdn.example.com/a.mp3', async () => [{ address: '10.1.1.1', family: 4 }])
      )
    ).toMatch(/private address/)
  })
})
