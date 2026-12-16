'use client'

import dynamic from 'next/dynamic'
import type { CallRoomJoin } from '@/features/calls/livekit/request-room'
import type {
  LiveKitConnectionState,
  LiveKitMediaControls,
} from '@/features/calls/providers/call-session-provider'
import type { MutableRefObject } from 'react'

const GroupCallRoom = dynamic(
  () =>
    import('@/features/calls/components/group-call-room').then((m) => m.GroupCallRoom),
  { ssr: false },
)

type LiveKitCallStageProps = {
  join: CallRoomJoin
  onLeave: () => void
  controlsRef: MutableRefObject<LiveKitMediaControls | null>
  connectionRef: MutableRefObject<((state: LiveKitConnectionState) => void) | null>
}

/** Full-screen LiveKit room. The 1:1 overlay stays mounted only when this is absent. */
export function LiveKitCallStage({ join, onLeave, controlsRef, connectionRef }: LiveKitCallStageProps) {
  return (
    <div className="fixed inset-0 z-[60] bg-black">
      <GroupCallRoom
        token={join.token}
        url={join.url}
        audioOnly={join.media === 'audio'}
        onLeave={onLeave}
        onControls={(controls) => {
          controlsRef.current = controls
        }}
        onConnection={(state) => connectionRef.current?.(state)}
      />
    </div>
  )
}
