import { AccessToken, TrackSource } from 'livekit-server-sdk'

const ROOM_TTL = '4h'

export async function mintGroupRoomToken(opts: {
  apiKey: string
  apiSecret: string
  identity: string
  name: string
  room: string
  canPublish?: boolean
  /** Students may publish a camera and nothing else. */
  cameraOnly?: boolean
  attributes?: Record<string, string>
}): Promise<string> {
  const token = new AccessToken(opts.apiKey, opts.apiSecret, {
    identity: opts.identity,
    name: opts.name,
    ttl: ROOM_TTL,
    attributes: opts.attributes,
  })
  token.addGrant({
    roomJoin: true,
    room: opts.room,
    canPublish: opts.canPublish !== false,
    canSubscribe: true,
    canPublishData: !opts.cameraOnly,
    ...(opts.cameraOnly ? { canPublishSources: [TrackSource.CAMERA] } : {}),
  })
  return token.toJwt()
}
