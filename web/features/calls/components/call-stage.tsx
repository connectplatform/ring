'use client'

import { useEffect, useState, type CSSProperties } from 'react'
import {
  RoomAudioRenderer,
  useLocalParticipant,
  useTracks,
  VideoTrack,
  type TrackReference,
} from '@livekit/components-react'
import { Track, VideoQuality } from 'livekit-client'
import { Maximize2, Mic, MicOff, Minimize2, MonitorUp, MonitorOff, Phone, PhoneOff, Video, VideoOff } from 'lucide-react'
import { startIncomingCallRingtone } from '@/features/calls/lib/call-ringtone'
import { useTranslations } from 'next-intl'
import { CallRoundButton } from '@/features/calls/components/call-round-button'
import { davinciGlassSurface } from '@/lib/ui/davinci/glass-surface'
import { cn } from '@/lib/utils'

type CallStageProps = {
  expanded: boolean
  onToggleExpanded: () => void
  onLeave: () => void
  onSetMicrophone: (on: boolean) => void
  onSetCamera: (on: boolean) => void
  onSetScreenShare: (on: boolean) => void
  canPublish?: boolean
  stageMode?: 'call' | 'class'
  showMic?: boolean
  showShare?: boolean
}

function Tile({
  track,
  className,
  style,
  quality,
  fit = 'cover',
  onClick,
}: {
  track: TrackReference
  className?: string
  style?: CSSProperties
  quality?: VideoQuality
  fit?: 'cover' | 'contain'
  onClick?: () => void
}) {
  const publication = track.publication as { setVideoQuality?: (quality: VideoQuality) => void } | undefined
  useEffect(() => {
    if (quality == null) return
    publication?.setVideoQuality?.(quality)
  }, [publication, quality])
  const classNames = cn(
    'relative overflow-hidden bg-black [&_video]:h-full [&_video]:w-full',
    fit === 'contain' ? '[&_video]:object-contain' : '[&_video]:object-cover',
    className,
  )
  const picture = (
    <VideoTrack
      trackRef={track}
      className={fit === 'contain' ? 'h-full w-full object-contain' : 'h-full w-full object-cover'}
    />
  )
  if (!onClick) {
    return (
      <div className={classNames} style={style}>
        {picture}
      </div>
    )
  }
  return (
    <button type="button" onClick={onClick} className={classNames} style={style}>
      {picture}
    </button>
  )
}

/** One room's picture. The dock and the full viewport are two layouts of this component. */
export function CallStage({
  expanded,
  onToggleExpanded,
  onLeave,
  onSetMicrophone,
  onSetCamera,
  onSetScreenShare,
  canPublish = true,
  stageMode = 'call',
  showMic = true,
  showShare = true,
}: CallStageProps) {
  const t = useTranslations('modules.messenger')
  const { localParticipant } = useLocalParticipant()
  const tracks = useTracks(
    [
      { source: Track.Source.Camera, withPlaceholder: false },
      { source: Track.Source.ScreenShare, withPlaceholder: false },
    ],
    { onlySubscribed: true },
  )
  const published = tracks.filter((track): track is TrackReference => Boolean(track.publication))
  const share =
    published.find((track) => track.source === Track.Source.ScreenShare && !track.participant.isLocal) ??
    published.find((track) => track.source === Track.Source.ScreenShare) ??
    null
  const cameras = published.filter((track) => track.source !== Track.Source.ScreenShare)
  const local = cameras.find((track) => track.participant.isLocal) ?? null
  const remotes = cameras.filter((track) => !track.participant.isLocal)
  const [swap, setSwap] = useState(false)
  const [lead, setLead] = useState(0)
  const [split, setSplit] = useState(false)

  const orderedRemotes = remotes.length
    ? [...remotes.slice(lead % remotes.length), ...remotes.slice(0, lead % remotes.length)]
    : []
  const remoteKey = orderedRemotes.map((track) => track.participant.identity).join('|')
  const expandedMany = stageMode !== 'class' && expanded && !share && orderedRemotes.length >= 2

  useEffect(() => {
    if (!expandedMany) {
      setSplit(false)
      return
    }
    setSplit(false)
    const frame = requestAnimationFrame(() => setSplit(true))
    return () => cancelAnimationFrame(frame)
  }, [expandedMany, remoteKey])

  const micOn = localParticipant.isMicrophoneEnabled
  const camOn = localParticipant.isCameraEnabled
  const sharing = localParticipant.isScreenShareEnabled
  const main = share ?? (swap ? local : orderedRemotes[0] ?? local)
  const teacherCamera = cameras.find((track) => track.participant.attributes?.role === 'teacher') ?? null
  const teacherShare =
    published.find(
      (track) =>
        track.source === Track.Source.ScreenShare && track.participant.attributes?.role === 'teacher',
    ) ?? null
  const classMain = teacherShare ?? teacherCamera ?? share ?? main
  const shownMain = stageMode === 'class' ? classMain : main
  const mini = stageMode === 'class'
    ? shownMain === local
      ? null
      : local
    : swap
      ? orderedRemotes[0] ?? null
      : local
  const largeQuality = expanded ? VideoQuality.HIGH : undefined

  function cycleMini() {
    if (remotes.length <= 1) {
      setSwap((value) => !value)
      return
    }
    setLead((value) => value + 1)
    setSwap(false)
  }

  return (
    <div
      className={cn(
        davinciGlassSurface,
        'pointer-events-auto relative overflow-hidden shadow-lg',
        expanded ? 'h-full w-full rounded-none' : 'w-[350px]',
      )}
    >
      <div className={cn(expanded ? 'h-full' : 'max-h-[calc(100dvh-5.5rem)] overflow-y-auto')}>
        {expandedMany ? (
          <div className="flex h-full min-h-[70vh] w-full">
            {orderedRemotes.slice(0, 2).map((track, index) => (
              <Tile
                key={track.participant.identity}
                track={track}
                quality={largeQuality}
                className="h-full transition-[width] duration-300 ease-out"
                style={{ width: split ? '50%' : index === 0 ? '100%' : '0%' }}
              />
            ))}
          </div>
        ) : stageMode !== 'class' && !expanded && !share && orderedRemotes.length > 1 ? (
          <div className="flex flex-col-reverse">
            {orderedRemotes.map((track) => (
              <Tile
                key={track.participant.identity}
                track={track}
                className="aspect-[3/4] w-full shrink-0"
              />
            ))}
          </div>
        ) : (
          <div className={cn('relative w-full', expanded ? 'h-full' : 'aspect-[4/3]')}>
            {shownMain ? (
              <Tile
                track={shownMain}
                quality={largeQuality}
                fit={
                  (stageMode === 'class' ? teacherShare : share) && shownMain === (teacherShare ?? share)
                    ? 'contain'
                    : 'cover'
                }
                className="absolute inset-0 h-full w-full"
              />
            ) : (
              <div className="absolute inset-0 bg-black/80" />
            )}
          </div>
        )}

      </div>

      {mini && (stageMode === 'class' || orderedRemotes.length > 0 || swap) && (
        <Tile
          track={mini}
          onClick={stageMode === 'class' ? undefined : cycleMini}
          className="absolute left-1/2 top-2 z-10 aspect-[3/4] w-24 -translate-x-1/2 rounded-[12px] ring-1 ring-white/30"
        />
      )}

      <div className="absolute right-2 top-2 z-20">
        <CallRoundButton tone="end" size="sm" label={t('callHangup')} onClick={onLeave}>
          <PhoneOff size={16} color="#ffffff" strokeWidth={2.25} />
        </CallRoundButton>
      </div>

      <div className="absolute inset-x-0 bottom-2 z-20 flex items-center justify-between px-3">
        {canPublish && showMic && (
          <CallRoundButton
            tone="neutral"
            size="sm"
            pressed={micOn}
            label={micOn ? t('callMute') : t('callUnmute')}
            onClick={() => onSetMicrophone(!micOn)}
          >
            {micOn ? <Mic size={16} color="#ffffff" /> : <MicOff size={16} color="#ffffff" />}
          </CallRoundButton>
        )}
        {canPublish && showShare && (
          <CallRoundButton
            tone="neutral"
            size="sm"
            pressed={sharing}
            label={sharing ? t('callStopShareScreen') : t('callShareScreen')}
            onClick={() => onSetScreenShare(!sharing)}
          >
            {sharing ? (
              <MonitorOff size={16} color="#ffffff" />
            ) : (
              <MonitorUp size={16} color="#ffffff" />
            )}
          </CallRoundButton>
        )}
        <CallRoundButton
          tone="neutral"
          size="sm"
          label={expanded ? t('callMinimize') : t('callRestore')}
          onClick={onToggleExpanded}
        >
          {expanded ? (
            <Minimize2 size={16} color="#ffffff" />
          ) : (
            <Maximize2 size={16} color="#ffffff" />
          )}
        </CallRoundButton>
        {canPublish && (
          <CallRoundButton
            tone="neutral"
            size="sm"
            pressed={camOn}
            label={camOn ? t('callStopVideo') : t('callStartVideo')}
            onClick={() => onSetCamera(!camOn)}
          >
            {camOn ? <Video size={16} color="#ffffff" /> : <VideoOff size={16} color="#ffffff" />}
          </CallRoundButton>
        )}
      </div>
      <RoomAudioRenderer />
    </div>
  )
}

export function CallJoinDock({
  onJoin,
  onDecline,
}: {
  onJoin: () => void
  onDecline: () => void
}) {
  const t = useTranslations('modules.messenger')
  useEffect(() => {
    const stop = startIncomingCallRingtone()
    const timer = window.setTimeout(stop, 60_000)
    return () => {
      stop()
      window.clearTimeout(timer)
    }
  }, [])
  return (
    <div
      className={cn(
        davinciGlassSurface,
        'pointer-events-auto absolute right-3 top-2 z-20 aspect-[4/3] w-[350px] shadow-lg',
      )}
    >
      <div className="absolute left-2 top-2">
        <CallRoundButton tone="answer" size="sm" label={t('callAccept')} onClick={onJoin}>
          <Phone size={16} color="#ffffff" />
        </CallRoundButton>
      </div>
      <div className="absolute right-2 top-2">
        <CallRoundButton tone="end" size="sm" label={t('callReject')} onClick={onDecline}>
          <PhoneOff size={16} color="#ffffff" strokeWidth={2.25} />
        </CallRoundButton>
      </div>
    </div>
  )
}
