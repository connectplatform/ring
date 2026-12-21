'use client'

import dynamic from 'next/dynamic'
import { useState, type MutableRefObject } from 'react'
import { CallStageBoundary } from '@/features/calls/components/call-stage-boundary'
import type { CallRoomJoin } from '@/features/calls/livekit/request-room'
import type {
  LiveKitConnectionState,
  LiveKitMediaControls,
  LiveKitMediaSync,
} from '@/features/calls/providers/call-session-provider'

const GroupCallRoom = dynamic(
  () =>
    import('@/features/calls/components/group-call-room').then((m) => m.GroupCallRoom),
  { ssr: false },
)

type LiveKitCallStageProps = {
  join: CallRoomJoin
  onLeave: () => void
  dockAnchor: { top: number; right: number } | null
  controlsRef: MutableRefObject<LiveKitMediaControls | null>
  mediaSyncRef: MutableRefObject<LiveKitMediaSync | null>
  connectionRef: MutableRefObject<((state: LiveKitConnectionState) => void) | null>
}

/** One LiveKit room. The messages column only supplies an anchor. */
export function LiveKitCallStage({
  join,
  onLeave,
  dockAnchor,
  controlsRef,
  mediaSyncRef,
  connectionRef,
}: LiveKitCallStageProps) {
  const [expanded, setExpanded] = useState(() => join.room.startsWith('class-'))
  const docked = !expanded && dockAnchor
  const style = expanded
    ? { top: 0, right: 0, left: 0, bottom: 0, width: '100%', height: '100%' }
    : docked
      ? { top: dockAnchor.top, right: dockAnchor.right, width: 350 }
      : { top: 80, right: 16, width: 350 }

  return (
    <div className="fixed z-[60]" style={style}>
      <CallStageBoundary onLeave={onLeave}>
      <GroupCallRoom
        token={join.token}
        url={join.url}
        audioOnly={join.media === 'audio'}
        canPublish={join.canPublish}
        publishAudio={join.publishAudio}
        publishVideo={join.publishVideo}
        stageMode={join.role === 'student' || join.role === 'teacher' ? 'class' : 'call'}
        expanded={expanded}
        onToggleExpanded={() => setExpanded((value) => !value)}
        onSetMicrophone={(on) => {
          const controls = controlsRef.current
          if (!controls) return
          void controls.setMicrophoneEnabled(on)
          mediaSyncRef.current?.audio(on)
        }}
        onSetCamera={(on) => {
          const controls = controlsRef.current
          if (!controls) return
          void controls.setCameraEnabled(on)
          mediaSyncRef.current?.video(on)
        }}
        onSetScreenShare={(on) => {
          const controls = controlsRef.current
          if (!controls) return
          void controls.setScreenShareEnabled(on)
        }}
        onLeave={onLeave}
        onControls={(controls) => {
          controlsRef.current = controls
        }}
        onConnection={(state) => connectionRef.current?.(state)}
      />
      </CallStageBoundary>
    </div>
  )
}
