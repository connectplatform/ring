'use client'

import { useEffect, useState } from 'react'
import { LiveKitRoom, useTracks, VideoTrack, type TrackReference } from '@livekit/components-react'
import { Track } from 'livekit-client'

type Preview = {
  live: boolean
  minutes: number
  participants: number
  token: string | null
  url: string
  room: string
}

function PreviewPicture() {
  const tracks = useTracks([{ source: Track.Source.Camera, withPlaceholder: false }], {
    onlySubscribed: true,
  })
  const remote = tracks.find(
    (track): track is TrackReference => Boolean(track.publication) && !track.participant.isLocal,
  )
  if (!remote) return <div className="h-full w-full bg-black" />
  return <VideoTrack trackRef={remote} className="h-full w-full object-cover" />
}

/** Muted look at a room you have not joined. One small tile, no audio. */
export function CallInvitePreview({
  conversationId,
  classId,
}: {
  conversationId?: string
  classId?: string
}) {
  const [preview, setPreview] = useState<Preview | null>(null)

  useEffect(() => {
    let stopped = false
    const load = async () => {
      const res = await fetch('/api/calls/rooms/preview', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(conversationId ? { conversationId } : { classId }),
      }).catch(() => null)
      if (!res?.ok || stopped) return
      const body = (await res.json()) as { data?: Preview }
      if (body.data) setPreview(body.data)
    }
    void load()
    const timer = window.setInterval(() => void load(), 15_000)
    return () => {
      stopped = true
      window.clearInterval(timer)
    }
  }, [classId, conversationId])

  return (
    <div className="relative mb-3 aspect-[4/3] w-full overflow-hidden rounded-[12px] bg-black">
      {preview?.token && preview.url ? (
        <LiveKitRoom
          token={preview.token}
          serverUrl={preview.url}
          connect
          audio={false}
          video={false}
          options={{ adaptiveStream: true, dynacast: true, disconnectOnPageLeave: false }}
        >
          <PreviewPicture />
        </LiveKitRoom>
      ) : null}
      <p className="absolute bottom-2 left-2 rounded-full bg-black/60 px-2 py-0.5 text-[11px] text-white">
        {preview?.minutes ?? 0} min · {preview?.participants ?? 0}
      </p>
    </div>
  )
}
