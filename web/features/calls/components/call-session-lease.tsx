'use client'

import { useEffect, useRef } from 'react'
import { useSession } from 'next-auth/react'
import type { CallMedia } from '@/features/calls/lib/call-types'
import { useCallSession } from '@/features/calls/providers/call-session-provider'
import { useTunnelChannel } from '@/hooks/use-tunnel-channel'
import type { TunnelMessage } from '@/lib/tunnel/types'
import { apiClient } from '@/lib/api-client'

const RING_TIMEOUT_MS = 45_000

/** Writes the call-event row. `ended` publishes hangup. `missed` publishes cancel. Both are idempotent. */
export async function postCallEvent(
  conversationId: string,
  callId: string,
  media: CallMedia,
  event: 'ended' | 'missed',
): Promise<void> {
  await fetch(`/api/conversations/${conversationId}/call-event`, {
    method: 'POST',
    credentials: 'include',
    keepalive: true,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ callId, event, media }),
  }).catch(() => {})
}

export function postCallEnded(conversationId: string, callId: string, media: CallMedia): Promise<void> {
  return postCallEvent(conversationId, callId, media, 'ended')
}

/**
 * Heartbeat, page hide, and remote hangup stay mounted with the LiveKit stage.
 * The messages hook can unmount without dropping the call row.
 */
export function CallSessionLease() {
  const { data: session } = useSession()
  const selfId = session?.user?.id ?? ''
  const { session: call, liveKit, setLiveKit, clearActiveCall, bindActiveCall } = useCallSession()
  const callRef = useRef(call)
  const liveRef = useRef(liveKit)
  callRef.current = call
  liveRef.current = liveKit

  useEffect(() => {
    const onHide = () => {
      const snap = callRef.current
      if (!liveRef.current) return
      if (snap.phase === 'idle' || snap.phase === 'ended') return
      if (!snap.conversationId || !snap.callId) return
      void postCallEnded(snap.conversationId, snap.callId, snap.media)
    }
    window.addEventListener('pagehide', onHide)
    return () => window.removeEventListener('pagehide', onHide)
  }, [])

  useEffect(() => {
    if (!liveKit) return
    if (call.phase !== 'outgoing') return
    if (!call.callId || !call.conversationId) return
    const callId = call.callId
    const conversationId = call.conversationId
    const media = call.media
    const timer = window.setTimeout(() => {
      if (callRef.current.phase !== 'outgoing' || callRef.current.callId !== callId) return
      void postCallEvent(conversationId, callId, media, 'missed')
      setLiveKit(null)
      clearActiveCall()
      window.dispatchEvent(new CustomEvent('ring:livekit-left'))
    }, RING_TIMEOUT_MS)
    return () => window.clearTimeout(timer)
  }, [call.callId, call.conversationId, call.media, call.phase, clearActiveCall, liveKit, setLiveKit])

  useEffect(() => {
    if (!liveKit) return
    if (call.phase !== 'connected' && call.phase !== 'reconnecting') return
    if (!call.callId) return
    const callId = call.callId
    const conversationId = call.conversationId
    const media = call.media
    let stopped = false
    const beat = async () => {
      const res = await apiClient
        .post<{ peerSeen: boolean; peerStale: boolean }>('/api/calls/live', { callId })
        .catch(() => null)
      if (stopped || !res?.success || !res.data?.peerStale) return
      if (conversationId) void postCallEnded(conversationId, callId, media)
      setLiveKit(null)
      clearActiveCall()
      window.dispatchEvent(new CustomEvent('ring:livekit-left'))
    }
    void beat()
    const timer = window.setInterval(() => void beat(), 8000)
    return () => {
      stopped = true
      window.clearInterval(timer)
    }
  }, [call.callId, call.conversationId, call.media, call.phase, clearActiveCall, liveKit, setLiveKit])

  useTunnelChannel({
    channel: call.conversationId ? `conversation:${call.conversationId}` : 'conversation:idle',
    enabled: Boolean(liveKit && call.conversationId),
    onTunnelMessage: (msg: TunnelMessage) => {
      if (!msg.event?.startsWith('call:')) return
      const payload = msg.payload as { fromUserId?: string; callId?: string } | undefined
      if (!payload?.callId || payload.callId !== callRef.current.callId) return
      if (payload.fromUserId && payload.fromUserId === selfId) return
      if (msg.event === 'call:accept' && callRef.current.phase === 'outgoing') {
        if (!callRef.current.conversationId || !callRef.current.callId) return
        bindActiveCall({
          conversationId: callRef.current.conversationId,
          peerUserId: callRef.current.peerUserId,
          callId: callRef.current.callId,
          media: callRef.current.media,
          phase: 'connected',
        })
        return
      }
      if (msg.event !== 'call:hangup' && msg.event !== 'call:reject' && msg.event !== 'call:cancel') {
        return
      }
      setLiveKit(null)
      clearActiveCall()
      window.dispatchEvent(new CustomEvent('ring:livekit-left'))
    },
  })

  return null
}
