'use client'

/**
 * 1:1 WebRTC call over Tunnel conversation channel + STUNner ICE.
 * UX lifecycle absorbed from connect-web-client NativeVideoCallService /
 * VideoCallScreen (invite → accept → connected → hangup) — media plane is
 * browser RTCPeerConnection, not Connect RTVS/FastTransponder.
 */

import { useCallback, useEffect, useRef, useState } from 'react'
import { useSession } from 'next-auth/react'
import { useTunnel } from '@/hooks/use-tunnel'
import { useTunnelChannel } from '@/hooks/use-tunnel-channel'
import { apiClient, ApiClientError } from '@/lib/api-client'
import {
  requestConversationRoom,
  type CallRoomJoin,
} from '@/features/calls/livekit/request-room'
import { fetchIceServers } from '@/features/calls/lib/fetch-ice-servers'
import { scheduleTurnCredentialRefresh } from '@/features/calls/lib/refresh-turn-credentials'
import type {
  CallMedia,
  CallPhase,
  CallSignalPayload,
  CallTransport,
} from '@/features/calls/lib/call-types'
import { emitConversationMessage } from '@/features/chat/lib/conversation-message-events'
import type { Message } from '@/features/chat/types'
import type { TunnelMessage } from '@/lib/tunnel/types'
import { useCallSessionOptional } from '@/features/calls/providers/call-session-provider'

function newCallId(selfId: string, peerId: string) {
  return `call_${selfId}_${peerId}_${Date.now()}`
}

export type IncomingCallInvite = CallSignalPayload & {
  conversationId: string
}

export type UseWebRtcCallOptions = {
  conversationId: string
  /** Peer user id (direct chat). Required to place a call. */
  peerUserId: string | null
  /** Display name for peer (system lines / UI); optional. */
  peerUserName?: string
  enabled?: boolean
  /**
   * Invite injected from user-scoped `calls:incoming` (global ring).
   * CallSessionProvider binds active PC identity across soft-nav.
   */
  injectedInvite?: IncomingCallInvite | null
  onInjectedInviteConsumed?: () => void
}

export type UseWebRtcCallReturn = {
  phase: CallPhase
  media: CallMedia
  callId: string | null
  error: string | null
  turnConfigured: boolean | null
  localStream: MediaStream | null
  remoteStream: MediaStream | null
  audioEnabled: boolean
  videoEnabled: boolean
  screenSharing: boolean
  transport: CallTransport
  startCall: (media: CallMedia) => Promise<{ ok: boolean; error?: string }>
  acceptCall: () => Promise<void>
  rejectCall: () => Promise<void>
  hangup: () => Promise<void>
  toggleAudio: () => void
  toggleVideo: () => void
  shareScreen: () => Promise<{ ok: boolean; error?: string }>
  stopScreenShare: () => Promise<void>
  listMediaDevices: () => Promise<MediaDeviceInfo[]>
  selectInputDevice: (kind: 'audioinput' | 'videoinput', deviceId: string) => Promise<void>
}

const DISCONNECT_GRACE_MS = 8000

/**
 * Ring timeout — an unanswered outgoing call auto-ends after 45s and records
 * event 'missed' (system line + call:cancel fan-out + pending-key clear).
 * Mirrors ConnectPlatform ring-timeout UX; callee banner clears via the cancel.
 */
const RING_TIMEOUT_MS = 45_000

export function useWebRtcCall(options: UseWebRtcCallOptions): UseWebRtcCallReturn {
  const {
    conversationId,
    peerUserId,
    peerUserName,
    enabled = true,
    injectedInvite = null,
    onInjectedInviteConsumed,
  } = options
  const { data: session } = useSession()
  const selfId = session?.user?.id ?? ''
  const selfName = session?.user?.name || session?.user?.email || 'User'
  const { publish, isConnected } = useTunnel({ autoConnect: false })
  const callSession = useCallSessionOptional()

  // Device picker: listMediaDevices(); screen share: shareScreen/stopScreenShare.
  // UPGRADE: IPv6 TURN — dual-stack ServiceLB / hostNetwork dataplane on k3s-or.
  // UPGRADE: LiveKit SFU for group mesh when >2 peers.

  const [phase, setPhaseState] = useState<CallPhase>('idle')
  const setCallPhase = useCallback((next: CallPhase) => {
    phaseRef.current = next
    setPhaseState(next)
  }, [])
  const [media, setMedia] = useState<CallMedia>('audio')
  const [callId, setCallId] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [turnConfigured, setTurnConfigured] = useState<boolean | null>(null)
  const [localStream, setLocalStream] = useState<MediaStream | null>(null)
  const [remoteStream, setRemoteStream] = useState<MediaStream | null>(null)
  const [audioEnabled, setAudioEnabled] = useState(true)
  const [videoEnabled, setVideoEnabled] = useState(true)
  const [screenSharing, setScreenSharing] = useState(false)
  const cameraTrackRef = useRef<MediaStreamTrack | null>(null)

  const pcRef = useRef<RTCPeerConnection | null>(null)
  const localRef = useRef<MediaStream | null>(null)
  const callIdRef = useRef<string | null>(null)
  const mediaRef = useRef<CallMedia>('audio')
  const phaseRef = useRef<CallPhase>('idle')
  const conversationIdRef = useRef(conversationId)
  const pendingIceRef = useRef<RTCIceCandidateInit[]>([])
  const pendingOfferRef = useRef<RTCSessionDescriptionInit | null>(null)
  const remoteDescSetRef = useRef(false)
  const disconnectTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const makingOfferRef = useRef(false)
  const cancelTurnRefreshRef = useRef<() => void>(() => {})
  const pendingLiveKitRef = useRef<CallRoomJoin | null>(null)
  const transportRef = useRef<CallTransport>('peer')
  const politeRef = useRef(false)
  const [transport, setTransport] = useState<CallTransport>('peer')

  conversationIdRef.current = conversationId
  callIdRef.current = callId
  mediaRef.current = media

  const clearDisconnectTimer = useCallback(() => {
    if (disconnectTimerRef.current) {
      clearTimeout(disconnectTimerRef.current)
      disconnectTimerRef.current = null
    }
  }, [])

  const signal = useCallback(
    async (event: string, payload: CallSignalPayload) => {
      if (!isConnected) {
        throw new Error('Realtime tunnel required for calls')
      }
      const cid = conversationIdRef.current
      if (!cid) throw new Error('No conversation for signaling')
      await publish(`conversation:${cid}`, event, payload)
    },
    [isConnected, publish],
  )

  const recordCallEnded = useCallback(
    async (reason: 'ended' | 'rejected' | 'failed' | 'missed') => {
      const cid = conversationIdRef.current
      const call = callIdRef.current
      if (!cid || !call) return
      try {
        const res = await apiClient.post(
          `/api/conversations/${cid}/call-event`,
          {
            callId: call,
            event: reason,
            peerUserName: peerUserName || undefined,
          },
          { timeout: 8000, retries: 0 },
        )
        const message = (res.data as { message?: Message } | undefined)?.message
        if (res.success && message && message.id) {
          emitConversationMessage(cid, message)
        }
      } catch {
        /* non-fatal */
      }
    },
    [peerUserName],
  )

  const cleanupMedia = useCallback(() => {
    cancelTurnRefreshRef.current()
    cancelTurnRefreshRef.current = () => {}
    clearDisconnectTimer()
    pendingIceRef.current = []
    pendingOfferRef.current = null
    remoteDescSetRef.current = false
    makingOfferRef.current = false
    localRef.current?.getTracks().forEach((t) => t.stop())
    localRef.current = null
    setLocalStream(null)
    setRemoteStream(null)
    try {
      pcRef.current?.close()
    } catch {
      /* ignore */
    }
    pcRef.current = null
  }, [clearDisconnectTimer])

  const resetIdle = useCallback(() => {
    pendingLiveKitRef.current = null
    callSession?.setLiveKit(null)
    cleanupMedia()
    setCallId(null)
    callIdRef.current = null
    setCallPhase('idle')
    setError(null)
    setAudioEnabled(true)
    setVideoEnabled(true)
  }, [callSession, cleanupMedia])

  /** Best-effort pending-invite clear (banner/deep-link replay idempotency). */
  const clearPendingInviteKey = useCallback((cid: string | null) => {
    if (!cid) return
    void apiClient
      .post('/api/calls/pending', { callId: cid })
      .catch(() => {})
  }, [])

  /** Caller ring-timeout — no answer after RING_TIMEOUT_MS → missed + teardown. */
  const timeoutMissed = useCallback(() => {
    if (phaseRef.current !== 'outgoing') return
    const cid = callIdRef.current
    clearPendingInviteKey(cid)
    void recordCallEnded('missed')
    resetIdle()
  }, [clearPendingInviteKey, recordCallEnded, resetIdle])

  useEffect(() => {
    if (phase !== 'outgoing') return
    const t = window.setTimeout(() => timeoutMissed(), RING_TIMEOUT_MS)
    return () => {
      window.clearTimeout(t)
    }
  }, [phase, timeoutMissed])

  const flushPendingIce = useCallback(async (pc: RTCPeerConnection) => {
    if (!remoteDescSetRef.current) return
    const queued = pendingIceRef.current.splice(0, pendingIceRef.current.length)
    for (const candidate of queued) {
      try {
        await pc.addIceCandidate(candidate)
      } catch {
        /* late/duplicate */
      }
    }
  }, [])

  const applyRemoteOffer = useCallback(
    async (pc: RTCPeerConnection, sdp: RTCSessionDescriptionInit) => {
      await pc.setRemoteDescription(sdp)
      remoteDescSetRef.current = true
      await flushPendingIce(pc)
      const answer = await pc.createAnswer()
      await pc.setLocalDescription(answer)
      const cid = callIdRef.current
      if (!cid || !selfId) return
      await signal('call:answer', {
        callId: cid,
        fromUserId: selfId,
        fromUserName: selfName,
        media: mediaRef.current,
        sdp: answer,
      })
    },
    [flushPendingIce, selfId, selfName, signal],
  )

  const ensurePc = useCallback(
    async (iceServers: RTCIceServer[]) => {
      if (pcRef.current) return pcRef.current
      // iceCandidatePoolSize: pre-allocate STUN/TURN candidates during the
      // getUserMedia warmup — shaves seconds off ICE establishment.
      const pc = new RTCPeerConnection({ iceServers, iceCandidatePoolSize: 4 })
      pcRef.current = pc

      pc.ontrack = (ev) => {
        const stream = ev.streams[0] || new MediaStream([ev.track])
        setRemoteStream((prev) => {
          if (prev && prev.id === stream.id) return prev
          if (prev && !ev.streams[0]) {
            prev.addTrack(ev.track)
            return prev
          }
          return stream
        })
      }

      pc.onicecandidate = (ev) => {
        const cid = callIdRef.current
        if (!ev.candidate || !cid || !selfId) return
        void signal('call:ice', {
          callId: cid,
          fromUserId: selfId,
          media: mediaRef.current,
          candidate: ev.candidate.toJSON(),
        }).catch(() => {})
      }

      pc.onnegotiationneeded = () => {
        if (transportRef.current !== 'peer') return
        const phaseNow = phaseRef.current
        if (phaseNow === 'idle' || phaseNow === 'outgoing' || phaseNow === 'incoming') return
        if (makingOfferRef.current) return
        if (politeRef.current && pc.signalingState !== 'stable') return
        void (async () => {
          try {
            makingOfferRef.current = true
            const offer = await pc.createOffer()
            if (pc.signalingState !== 'stable') return
            await pc.setLocalDescription(offer)
            const cid = callIdRef.current
            if (!cid || !selfId) return
            await signal('call:offer', {
              callId: cid,
              fromUserId: selfId,
              media: mediaRef.current,
              sdp: offer,
            })
          } catch {
            /* glare or a closed peer connection */
          } finally {
            makingOfferRef.current = false
          }
        })()
      }

      pc.onconnectionstatechange = () => {
        const state = pc.connectionState
        if (state === 'connected' || state === 'connecting') {
          clearDisconnectTimer()
          if (state === 'connected') {
            setCallPhase('connected')
          }
          return
        }

        if (state === 'disconnected') {
          clearDisconnectTimer()
          setCallPhase('reconnecting')
          try {
            pc.restartIce()
          } catch {
            /* ignore */
          }
          disconnectTimerRef.current = setTimeout(() => {
            if (pc.connectionState === 'disconnected' || pc.connectionState === 'failed') {
              if (phaseRef.current !== 'idle' && phaseRef.current !== 'ended') {
                void recordCallEnded('failed')
                setCallPhase('ended')
                window.setTimeout(() => resetIdle(), 1200)
              }
            }
          }, DISCONNECT_GRACE_MS)
          return
        }

        if (state === 'failed' || state === 'closed') {
          clearDisconnectTimer()
          if (phaseRef.current !== 'idle' && phaseRef.current !== 'ended') {
            void recordCallEnded('failed')
            setCallPhase('ended')
            window.setTimeout(() => resetIdle(), 1200)
          }
        }
      }

      return pc
    },
    [clearDisconnectTimer, recordCallEnded, resetIdle, selfId, signal],
  )

  const attachLocal = useCallback(async (m: CallMedia) => {
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: true,
      video: m === 'video',
    })
    localRef.current = stream
    setLocalStream(stream)
    setAudioEnabled(true)
    setVideoEnabled(m === 'video')
    const pc = pcRef.current
    if (pc) {
      for (const track of stream.getTracks()) {
        pc.addTrack(track, stream)
      }
    }
    return stream
  }, [])

  const startCall = useCallback(
    async (m: CallMedia): Promise<{ ok: boolean; error?: string }> => {
      if (!selfId || !peerUserId) {
        const msg = 'No peer for this conversation'
        setError(msg)
        return { ok: false, error: msg }
      }
      if (phaseRef.current !== 'idle') return { ok: false, error: 'Call already in progress' }
      if (!isConnected) {
        const msg = 'Realtime tunnel required for calls'
        setError(msg)
        return { ok: false, error: msg }
      }

      try {
        setError(null)
        let chosen: CallTransport = 'peer'
        try {
          const liveKit = await requestConversationRoom(conversationId, m)
          if (liveKit) {
            pendingLiveKitRef.current = liveKit
            chosen = 'livekit'
          }
        } catch (error) {
          if (!(error instanceof ApiClientError && error.statusCode === 503)) throw error
        }
        transportRef.current = chosen
        setTransport(chosen)
        politeRef.current = false
        const id = newCallId(selfId, peerUserId)
        setCallId(id)
        callIdRef.current = id
        setMedia(m)
        mediaRef.current = m
        setCallPhase('outgoing')
        if (chosen === 'peer') {
        const { iceServers, turnConfigured: tc, ttl } = await fetchIceServers({
          force: true,
        })
        setTurnConfigured(tc)

        await ensurePc(iceServers)
        cancelTurnRefreshRef.current()
        cancelTurnRefreshRef.current = scheduleTurnCredentialRefresh(
          () => pcRef.current,
          ttl,
        )
        await attachLocal(m)
        }

        // retries: 0 — invite system line is setNxPx-deduped server-side; avoid client double-post.
        // Offline peer: call-invite route sends CALL_INVITE via notification dual-stack (FCM + web-push).
        const inviteRes = await apiClient.post(
          `/api/conversations/${conversationId}/call-invite`,
            {
              callId: id,
              media: m,
              peerUserId,
              fromUserName: selfName,
              transport: chosen,
            },
          { timeout: 10000, retries: 0 },
        )
        if (!inviteRes.success) {
          throw new Error(inviteRes.error || 'Invite failed')
        }
        if (chosen === 'livekit' && pendingLiveKitRef.current) {
          callSession?.setLiveKit(pendingLiveKitRef.current)
        }
        const systemMessage = (inviteRes.data as { message?: Message } | undefined)?.message
        if (systemMessage?.id) {
          emitConversationMessage(conversationId, systemMessage)
        }
        return { ok: true }
      } catch (e) {
        pendingLiveKitRef.current = null
        callSession?.setLiveKit(null)
        const msg = e instanceof Error ? e.message : 'Failed to start call'
        setError(msg)
        resetIdle()
        return { ok: false, error: msg }
      }
    },
    [
      attachLocal,
      callSession,
      conversationId,
      ensurePc,
      isConnected,
      peerUserId,
      resetIdle,
      selfId,
      selfName,
    ],
  )

  const acceptCall = useCallback(async () => {
    if (!selfId || !callIdRef.current) {
      setError('Call is not ready')
      return
    }
    if (phaseRef.current !== 'incoming') return
    if (!isConnected) {
      setError('Realtime tunnel required for calls')
      return
    }

    try {
      setError(null)
      if (transportRef.current === 'livekit') {
        const liveKit =
          pendingLiveKitRef.current ??
          (await requestConversationRoom(conversationIdRef.current, mediaRef.current))
        if (!liveKit) {
          throw new Error('LiveKit room unavailable')
        }
        politeRef.current = true
        await signal('call:accept', {
          callId: callIdRef.current,
          fromUserId: selfId,
          fromUserName: selfName,
          media: mediaRef.current,
          transport: 'livekit',
        })
        void apiClient
          .post(
            `/api/conversations/${conversationIdRef.current}/call-event`,
            { callId: callIdRef.current, event: 'answered', media: mediaRef.current },
            { timeout: 8000, retries: 0 },
          )
          .catch(() => {})
        clearPendingInviteKey(callIdRef.current)
        callSession?.setLiveKit(liveKit)
        setCallPhase('connected')
        return
      }
      politeRef.current = true
      setCallPhase('connecting')

      const { iceServers, turnConfigured: tc, ttl } = await fetchIceServers({
        force: true,
      })
      setTurnConfigured(tc)
      const pc = await ensurePc(iceServers)
      cancelTurnRefreshRef.current()
      cancelTurnRefreshRef.current = scheduleTurnCredentialRefresh(
        () => pcRef.current,
        ttl,
      )
      await attachLocal(mediaRef.current)

      // Flush offer that arrived while getUserMedia was in flight.
      const pending = pendingOfferRef.current
      pendingOfferRef.current = null

      await signal('call:accept', {
        callId: callIdRef.current,
        fromUserId: selfId,
        fromUserName: selfName,
        media: mediaRef.current,
        transport: 'peer',
      })
      void apiClient
        .post(
          `/api/conversations/${conversationIdRef.current}/call-event`,
          { callId: callIdRef.current, event: 'answered', media: mediaRef.current },
          { timeout: 8000, retries: 0 },
        )
        .catch(() => {})

      // Consume the pending replay key so reloads/deep-links don't resurrect it.
      clearPendingInviteKey(callIdRef.current)

      if (pending) {
        await applyRemoteOffer(pc, pending)
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to accept call')
      setCallPhase('incoming')
    }
  }, [
    applyRemoteOffer,
    attachLocal,
    callSession,
    ensurePc,
    isConnected,
    selfId,
    selfName,
    signal,
  ])

  const rejectCall = useCallback(async () => {
    const cid = callIdRef.current
    if (cid && selfId) {
      try {
        await signal('call:reject', {
          callId: cid,
          fromUserId: selfId,
          media: mediaRef.current,
          reason: 'rejected',
        })
      } catch {
        /* ignore */
      }
      clearPendingInviteKey(cid)
      void recordCallEnded('rejected')
    }
    resetIdle()
  }, [recordCallEnded, resetIdle, selfId, signal])

  const hangup = useCallback(async () => {
    const cid = callIdRef.current
    const wasActive = phaseRef.current !== 'idle' && phaseRef.current !== 'ended'
    if (cid && selfId && wasActive) {
      // Fire-and-forget hangup signal — do not block call-event / system line on stalled tunnel.
      void signal('call:hangup', {
        callId: cid,
        fromUserId: selfId,
        media: mediaRef.current,
      }).catch(() => {
        /* ignore */
      })
      void recordCallEnded('ended')
    }
    pendingLiveKitRef.current = null
    callSession?.setLiveKit(null)
    setCallPhase('ended')
    window.setTimeout(() => resetIdle(), 600)
  }, [callSession, recordCallEnded, resetIdle, selfId, signal])

  const toggleAudio = useCallback(() => {
    const next = !audioEnabled
    if (transportRef.current === 'livekit') {
      void callSession?.liveKitControlsRef.current?.setMicrophoneEnabled(next)
      setAudioEnabled(next)
      return
    }
    localRef.current?.getAudioTracks().forEach((t) => {
      t.enabled = next
    })
    setAudioEnabled(next)
  }, [audioEnabled, callSession])

  const toggleVideo = useCallback(() => {
    const next = !videoEnabled
    if (transportRef.current === 'livekit') {
      void callSession?.liveKitControlsRef.current?.setCameraEnabled(next)
      setVideoEnabled(next)
      return
    }
    const pc = pcRef.current
    const hasVideo = Boolean(localRef.current?.getVideoTracks().some((t) => t.readyState === 'live'))
    if (next && pc && !hasVideo) {
      void (async () => {
        const cam = await navigator.mediaDevices.getUserMedia({ video: true, audio: false })
        const track = cam.getVideoTracks()[0]
        if (!track || !localRef.current) return
        cameraTrackRef.current = track
        localRef.current.addTrack(track)
        pc.addTrack(track, localRef.current)
        setLocalStream(localRef.current)
        setVideoEnabled(true)
      })()
      return
    }
    localRef.current?.getVideoTracks().forEach((t) => {
      t.enabled = next
    })
    setVideoEnabled(next)
  }, [callSession, videoEnabled])

  const listMediaDevices = useCallback(async () => {
    if (!navigator.mediaDevices?.enumerateDevices) return []
    return navigator.mediaDevices.enumerateDevices()
  }, [])

  const selectInputDevice = useCallback(async (kind: 'audioinput' | 'videoinput', deviceId: string) => {
    const stream = await navigator.mediaDevices.getUserMedia(
      kind === 'audioinput'
        ? { audio: { deviceId: { exact: deviceId } }, video: false }
        : { audio: false, video: { deviceId: { exact: deviceId } } },
    )
    const track = stream.getTracks()[0]
    if (!track) return
    const pc = pcRef.current
    const sender = pc?.getSenders().find((item) => item.track?.kind === track.kind)
    if (sender) await sender.replaceTrack(track)
    else if (pc && localRef.current) pc.addTrack(track, localRef.current)
    const local = localRef.current
    if (local) {
      local.getTracks().filter((item) => item.kind === track.kind && item !== track).forEach((item) => {
        item.stop()
        local.removeTrack(item)
      })
      if (!local.getTracks().includes(track)) local.addTrack(track)
      setLocalStream(local)
    }
    if (kind === 'videoinput') cameraTrackRef.current = track
  }, [])

  const stopScreenShare = useCallback(async () => {
    if (transportRef.current === 'livekit') {
      await callSession?.liveKitControlsRef.current?.setScreenShareEnabled(false)
      setScreenSharing(false)
      return
    }
    const pc = pcRef.current
    const cam = cameraTrackRef.current
    if (pc && cam) {
      const sender = pc.getSenders().find((s) => s.track?.kind === 'video')
      if (sender) await sender.replaceTrack(cam)
      const stream = localRef.current
      if (stream) {
        stream.getVideoTracks().forEach((t) => {
          if (t !== cam) {
            t.stop()
            stream.removeTrack(t)
          }
        })
        if (!stream.getVideoTracks().includes(cam)) stream.addTrack(cam)
        setLocalStream(stream)
      }
    }
    setScreenSharing(false)
  }, [callSession])

  const shareScreen = useCallback(async () => {
    try {
      if (transportRef.current === 'livekit') {
        await callSession?.liveKitControlsRef.current?.setScreenShareEnabled(true)
        setScreenSharing(true)
        return { ok: true }
      }
      const pc = pcRef.current
      if (!pc || !localRef.current) {
        return { ok: false, error: 'No active call' }
      }
      const display = await navigator.mediaDevices.getDisplayMedia({
        video: true,
        audio: false,
      })
      const displayTrack = display.getVideoTracks()[0]
      if (!displayTrack) {
        return { ok: false, error: 'No display track' }
      }
      const currentVideo = localRef.current.getVideoTracks()[0] || null
      cameraTrackRef.current = currentVideo
      const sender = pc.getSenders().find((s) => s.track?.kind === 'video')
      if (sender) {
        await sender.replaceTrack(displayTrack)
      } else {
        pc.addTrack(displayTrack, localRef.current)
      }
      if (currentVideo) {
        localRef.current.removeTrack(currentVideo)
      }
      localRef.current.addTrack(displayTrack)
      setLocalStream(localRef.current)
      setScreenSharing(true)
      displayTrack.onended = () => {
        void stopScreenShare()
      }
      return { ok: true }
    } catch (e) {
      return {
        ok: false,
        error: e instanceof Error ? e.message : 'Screen share failed',
      }
    }
  }, [callSession, stopScreenShare])

  const handleSignal = useCallback(
    async (msg: TunnelMessage) => {
      if (!selfId || !msg.event?.startsWith('call:') || !msg.payload) return
      const payload = msg.payload as CallSignalPayload
      if (!payload.callId || !payload.fromUserId) return
      if (payload.fromUserId === selfId) return

      const event = msg.event

      if (event === 'call:invite') {
        if (phaseRef.current !== 'idle') {
          void signal('call:reject', {
            callId: payload.callId,
            fromUserId: selfId,
            media: payload.media,
            reason: 'busy',
          }).catch(() => {})
          return
        }
        setCallId(payload.callId)
        callIdRef.current = payload.callId
        setMedia(payload.media)
        mediaRef.current = payload.media
        transportRef.current = payload.transport === 'livekit' ? 'livekit' : 'peer'
        setTransport(transportRef.current)
        setCallPhase('incoming')
        return
      }

      if (payload.callId !== callIdRef.current) return

      if (event === 'call:reject' || event === 'call:hangup' || event === 'call:cancel') {
        pendingLiveKitRef.current = null
        callSession?.setLiveKit(null)
        setCallPhase('ended')
        window.setTimeout(() => resetIdle(), 800)
        return
      }

      if (event === 'call:accept' && phaseRef.current === 'outgoing') {
        const waitingRoom = pendingLiveKitRef.current
        if (waitingRoom) {
          pendingLiveKitRef.current = null
          callSession?.setLiveKit(waitingRoom)
          setCallPhase('connected')
          return
        }
        if (transportRef.current === 'livekit') {
          setError('LiveKit room was not ready')
          return
        }
        if (makingOfferRef.current) return
        makingOfferRef.current = true
        try {
          setCallPhase('connecting')
          const pc = pcRef.current
          if (!pc) return
          const offer = await pc.createOffer()
          await pc.setLocalDescription(offer)
          await signal('call:offer', {
            callId: payload.callId,
            fromUserId: selfId,
            media: mediaRef.current,
            sdp: offer,
          })
        } catch (e) {
          setError(e instanceof Error ? e.message : 'Offer failed')
          await hangup()
        } finally {
          makingOfferRef.current = false
        }
        return
      }

      if (event === 'call:offer' && payload.sdp) {
        try {
          const pc = pcRef.current
          if (!pc || phaseRef.current === 'incoming') {
            // PC not ready yet (still in getUserMedia) — queue for acceptCall flush.
            pendingOfferRef.current = payload.sdp
            return
          }
          await applyRemoteOffer(pc, payload.sdp)
        } catch (e) {
          setError(e instanceof Error ? e.message : 'Answer failed')
          await hangup()
        }
        return
      }

      if (event === 'call:answer' && payload.sdp) {
        try {
          const pc = pcRef.current
          if (!pc) return
          await pc.setRemoteDescription(payload.sdp)
          remoteDescSetRef.current = true
          await flushPendingIce(pc)
        } catch (e) {
          setError(e instanceof Error ? e.message : 'Remote answer failed')
          await hangup()
        }
        return
      }

      if (event === 'call:ice' && payload.candidate) {
        const pc = pcRef.current
        if (!pc || !remoteDescSetRef.current) {
          pendingIceRef.current.push(payload.candidate)
          return
        }
        try {
          await pc.addIceCandidate(payload.candidate)
        } catch {
          /* late/duplicate candidates */
        }
      }
    },
    [applyRemoteOffer, callSession, flushPendingIce, hangup, resetIdle, selfId, signal],
  )

  // Keep Tunnel subscribe alive when an injected invite is pending even if callPeer
  // has not loaded yet (global-accept race).
  const signalingEnabled = Boolean(
    selfId &&
      conversationId &&
      (enabled ||
        (injectedInvite && injectedInvite.conversationId === conversationId) ||
        phase !== 'idle'),
  )

  useTunnelChannel({
    channel: `conversation:${conversationId}`,
    enabled: signalingEnabled,
    onTunnelMessage: handleSignal,
  })

  const onAnsweredElsewhere = useCallback(
    (msg: TunnelMessage) => {
      const payload = msg.payload as CallSignalPayload | undefined
      if (payload?.reason !== 'answered-elsewhere') return
      if (!payload.callId || payload.callId !== callIdRef.current) return
      if (phaseRef.current === 'connected' || phaseRef.current === 'connecting' || phaseRef.current === 'reconnecting') {
        return
      }
      pendingLiveKitRef.current = null
      callSession?.setLiveKit(null)
      setCallPhase('ended')
      window.setTimeout(() => resetIdle(), 400)
    },
    [callSession, resetIdle],
  )

  useTunnelChannel({
    channel: 'calls:incoming',
    enabled: Boolean(selfId),
    onTunnelMessage: onAnsweredElsewhere,
  })

  useEffect(() => {
    if (!callSession) return
    callSession.liveKitMediaSyncRef.current = {
      audio: setAudioEnabled,
      video: setVideoEnabled,
    }
    return () => {
      callSession.liveKitMediaSyncRef.current = null
    }
  }, [callSession])

  useEffect(() => {
    if (!callSession) return
    callSession.liveKitConnectionRef.current = (state) => {
      if (state === 'reconnecting') setCallPhase('reconnecting')
      if (state === 'connected' && phaseRef.current === 'reconnecting') setCallPhase('connected')
      if (state === 'ended' && phaseRef.current !== 'ended' && phaseRef.current !== 'idle') {
        void hangup()
      }
    }
    return () => {
      callSession.liveKitConnectionRef.current = null
    }
  }, [callSession, hangup])

  // Heartbeat and pagehide live on CallSessionLease so they survive leaving Messages.

  // Apply global incoming invite after navigating to the conversation.
  useEffect(() => {
    if (!injectedInvite || !selfId) return
    if (injectedInvite.conversationId !== conversationId) return
    if (phaseRef.current !== 'idle') {
      onInjectedInviteConsumed?.()
      return
    }
    setCallId(injectedInvite.callId)
    callIdRef.current = injectedInvite.callId
    setMedia(injectedInvite.media)
    mediaRef.current = injectedInvite.media
    transportRef.current = injectedInvite.transport === 'livekit' ? 'livekit' : 'peer'
    setTransport(transportRef.current)
    setCallPhase('incoming')
    onInjectedInviteConsumed?.()
  }, [conversationId, injectedInvite, onInjectedInviteConsumed, selfId])

  useEffect(() => {
    const onLeft = () => {
      if (phaseRef.current === 'ended' || phaseRef.current === 'idle') return
      if (pcRef.current) return
      // The session lease already wrote the call-event row.
      pendingLiveKitRef.current = null
      setCallPhase('ended')
      window.setTimeout(() => resetIdle(), 600)
    }
    window.addEventListener('ring:livekit-left', onLeft)
    return () => window.removeEventListener('ring:livekit-left', onLeft)
  }, [resetIdle])

  // Switching threads mid-call must hang up — PC/signaling are conversation-scoped.
  // CallSessionProvider can keepAlive for same-conversation soft-nav; cross-thread still hangs up.
  const activeCallConversationRef = useRef<string | null>(null)
  useEffect(() => {
    if (phase !== 'idle' && phase !== 'ended') {
      callSession?.bindActiveCall({
        conversationId,
        peerUserId,
        callId: callIdRef.current,
        media: mediaRef.current,
        phase,
      })
      if (
        activeCallConversationRef.current &&
        activeCallConversationRef.current !== conversationId
      ) {
        const shouldHangup =
          callSession?.shouldHangupOnConversationChange(conversationId, phase) ??
          true
        if (shouldHangup) {
          void hangup()
        }
      }
      activeCallConversationRef.current = conversationId
    } else if (phase === 'idle') {
      activeCallConversationRef.current = null
      callSession?.clearActiveCall()
    }
  }, [callSession, conversationId, hangup, peerUserId, phase])

  useEffect(() => {
    return () => {
      clearDisconnectTimer()
      cleanupMedia()
    }
  }, [cleanupMedia, clearDisconnectTimer])

  return {
    phase,
    transport,
    media,
    callId,
    error,
    turnConfigured,
    localStream,
    remoteStream,
    audioEnabled,
    videoEnabled,
    screenSharing,
    startCall,
    acceptCall,
    rejectCall,
    hangup,
    toggleAudio,
    toggleVideo,
    shareScreen,
    stopScreenShare,
    listMediaDevices,
    selectInputDevice,
  }
}
