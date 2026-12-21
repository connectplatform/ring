'use client'

import { useEffect, useRef } from 'react'
import { LiveKitRoom, useRoomContext } from '@livekit/components-react'
import { CallStage } from '@/features/calls/components/call-stage'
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
  canPublish?: boolean
  publishAudio?: boolean
  publishVideo?: boolean
  stageMode?: 'call' | 'class'
  expanded: boolean
  onToggleExpanded: () => void
  onSetMicrophone: (on: boolean) => void
  onSetCamera: (on: boolean) => void
  onSetScreenShare: (on: boolean) => void
  onControls?: (controls: LiveKitMediaControls | null) => void
  onConnection?: (state: LiveKitConnectionState) => void
}

function mapConnection(state: ConnectionState): LiveKitConnectionState | null {
  if (state === ConnectionState.Reconnecting || state === ConnectionState.SignalReconnecting) {
    return 'reconnecting'
  }
  if (state === ConnectionState.Connected) return 'connected'
  return null
}

function RoomBridge({
  onControls,
  onConnection,
  onDropped,
}: {
  onControls?: (controls: LiveKitMediaControls | null) => void
  onConnection?: (state: LiveKitConnectionState) => void
  onDropped?: () => void
}) {
  const room = useRoomContext() as Room
  const sawConnected = useRef(false)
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
      if (state === ConnectionState.Connected) sawConnected.current = true
      const mapped = mapConnection(state)
      if (mapped) onConnection(mapped)
    }
    room.on(RoomEvent.ConnectionStateChanged, onState)
    const onDisconnected = () => {
      // pagehide, a permission prompt, or an aborted connect emits this before
      // Connected. That is not the user hanging up.
      if (!sawConnected.current) return
      onDropped?.()
    }
    room.on(RoomEvent.Disconnected, onDisconnected)
    return () => {
      room.off(RoomEvent.ConnectionStateChanged, onState)
      room.off(RoomEvent.Disconnected, onDisconnected)
    }
  }, [onConnection, onDropped, room])

  return null
}

/** LiveKit conference. Direct calls pass audioOnly so the camera stays off. */
export function GroupCallRoom({
  token,
  url,
  onLeave,
  audioOnly = false,
  canPublish = true,
  publishAudio = true,
  publishVideo,
  stageMode = 'call',
  expanded,
  onToggleExpanded,
  onSetMicrophone,
  onSetCamera,
  onSetScreenShare,
  onControls,
  onConnection,
}: GroupCallRoomProps) {
  return (
    <LiveKitRoom
      token={token}
      serverUrl={url}
      connect
      audio={publishAudio}
      video={publishVideo ?? (canPublish && !audioOnly)}
      options={{ adaptiveStream: true, dynacast: true, disconnectOnPageLeave: false }}
    >
      <RoomBridge onControls={onControls} onConnection={onConnection} onDropped={onLeave} />
      <CallStage
        expanded={expanded}
        onToggleExpanded={onToggleExpanded}
        onLeave={onLeave}
        onSetMicrophone={onSetMicrophone}
        onSetCamera={onSetCamera}
        onSetScreenShare={onSetScreenShare}
        canPublish={canPublish}
        stageMode={stageMode}
        showMic={publishAudio}
        showShare={stageMode !== 'class' || publishAudio}
      />
    </LiveKitRoom>
  )
}
