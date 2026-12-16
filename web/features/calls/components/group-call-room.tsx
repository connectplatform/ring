'use client'

import { useEffect } from 'react'
import { LiveKitRoom, VideoConference, useRoomContext } from '@livekit/components-react'
import '@livekit/components-styles'
import { ConnectionState, RoomEvent, type Room } from 'livekit-client'
import type {
  LiveKitConnectionState,
  LiveKitMediaControls,
} from '@/features/calls/providers/call-session-provider'

type GroupCallRoomProps = {
  token: string
  url: string
  onLeave: () => void
  audioOnly?: boolean
  onControls?: (controls: LiveKitMediaControls | null) => void
  onConnection?: (state: LiveKitConnectionState) => void
}

function mapConnection(state: ConnectionState): LiveKitConnectionState | null {
  if (state === ConnectionState.Reconnecting || state === ConnectionState.SignalReconnecting) {
    return 'reconnecting'
  }
  if (state === ConnectionState.Connected) return 'connected'
  if (state === ConnectionState.Disconnected) return 'ended'
  return null
}

function RoomBridge({
  onControls,
  onConnection,
}: {
  onControls?: (controls: LiveKitMediaControls | null) => void
  onConnection?: (state: LiveKitConnectionState) => void
}) {
  const room = useRoomContext() as Room
  useEffect(() => {
    if (!onControls) return
    onControls({
      setMicrophoneEnabled: async (on) => {
        await room.localParticipant.setMicrophoneEnabled(on)
      },
      setCameraEnabled: async (on) => {
        await room.localParticipant.setCameraEnabled(on)
      },
      setScreenShareEnabled: async (on) => {
        await room.localParticipant.setScreenShareEnabled(on)
      },
    })
    return () => onControls(null)
  }, [onControls, room])

  useEffect(() => {
    if (!onConnection) return
    const onState = (state: ConnectionState) => {
      const mapped = mapConnection(state)
      if (mapped) onConnection(mapped)
    }
    room.on(RoomEvent.ConnectionStateChanged, onState)
    return () => {
      room.off(RoomEvent.ConnectionStateChanged, onState)
    }
  }, [onConnection, room])

  return null
}

/** LiveKit conference. Direct calls pass audioOnly so the camera stays off. */
export function GroupCallRoom({
  token,
  url,
  onLeave,
  audioOnly = false,
  onControls,
  onConnection,
}: GroupCallRoomProps) {
  return (
    <div className="h-full min-h-0">
      <LiveKitRoom
        token={token}
        serverUrl={url}
        connect
        audio
        video={!audioOnly}
        onDisconnected={onLeave}
        style={{ height: '100%' }}
      >
        <RoomBridge onControls={onControls} onConnection={onConnection} />
        <VideoConference />
      </LiveKitRoom>
    </div>
  )
}
