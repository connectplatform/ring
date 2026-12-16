/** WebRTC call signaling over Tunnel `conversation:{id}` (reuse typing channel). */

export type CallMedia = 'audio' | 'video'

export type CallTransport = 'livekit' | 'peer'

export type CallPhase =
  | 'idle'
  | 'outgoing'
  | 'incoming'
  | 'connecting'
  | 'connected'
  | 'reconnecting'
  | 'ended'

export type CallSignalEvent =
  | 'call:invite'
  | 'call:accept'
  | 'call:reject'
  | 'call:cancel'
  | 'call:offer'
  | 'call:answer'
  | 'call:ice'
  | 'call:hangup'

export type CallSignalPayload = {
  callId: string
  fromUserId: string
  fromUserName?: string
  media: CallMedia
  /** Caller decision. Callee follows this. Absent invites are peer-connection calls. */
  transport?: CallTransport
  /** SDP for offer/answer */
  sdp?: RTCSessionDescriptionInit
  /** ICE candidate */
  candidate?: RTCIceCandidateInit
  reason?: string
}

export type IceServersResponse = {
  success: boolean
  data?: {
    iceServers: RTCIceServer[]
    turnConfigured: boolean
  }
  error?: string
}
