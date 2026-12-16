import { AccessToken } from 'livekit-server-sdk'

const ROOM_TTL = '4h'

export async function mintGroupRoomToken(opts: {
  apiKey: string
  apiSecret: string
  identity: string
  name: string
  room: string
}): Promise<string> {
  const token = new AccessToken(opts.apiKey, opts.apiSecret, {
    identity: opts.identity,
    name: opts.name,
    ttl: ROOM_TTL,
  })
  token.addGrant({
    roomJoin: true,
    room: opts.room,
    canPublish: true,
    canSubscribe: true,
    canPublishData: true,
  })
  return token.toJwt()
}
