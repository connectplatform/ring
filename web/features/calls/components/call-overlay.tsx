'use client'

/**
 * Call overlay — control UX absorbed from connect-web-client CallControls /
 * VideoCallScreen (mute, camera, end, accept/reject, screen share, minimize
 * to PiP card). Ring media = WebRTC.
 */

import { useEffect, useRef, useState } from 'react'
import {
  Maximize2,
  Mic,
  MicOff,
  Minimize2,
  MonitorOff,
  MonitorUp,
  Phone,
  PhoneOff,
  Video,
  VideoOff,
} from 'lucide-react'
import { CallRoundButton } from '@/features/calls/components/call-round-button'
import { cn } from '@/lib/utils'
import { useTranslations } from 'next-intl'
import { toast } from '@/hooks/use-toast'
import type { UseWebRtcCallReturn } from '@/features/calls/use-webrtc-call'

type CallOverlayProps = {
  call: UseWebRtcCallReturn
  peerLabel: string
  className?: string
}

function MediaPreview({
  stream,
  muted,
  mirror,
  className,
}: {
  stream: MediaStream | null
  muted?: boolean
  mirror?: boolean
  className?: string
}) {
  const ref = useRef<HTMLVideoElement>(null)
  useEffect(() => {
    const el = ref.current
    if (!el) return
    el.srcObject = stream
    return () => {
      el.srcObject = null
    }
  }, [stream])

  if (!stream) return null
  return (
    <video
      ref={ref}
      autoPlay
      playsInline
      muted={muted}
      className={cn(mirror && 'scale-x-[-1]', className)}
    />
  )
}

/** Always mount remote audio so audio-only calls actually play. */
function RemoteAudio({ stream }: { stream: MediaStream | null }) {
  const ref = useRef<HTMLAudioElement>(null)
  useEffect(() => {
    const el = ref.current
    if (!el) return
    el.srcObject = stream
    // Browsers may block autoplay until a user gesture; accept/startCall is that gesture.
    void el.play().catch(() => {})
    return () => {
      el.srcObject = null
    }
  }, [stream])

  if (!stream) return null
  return <audio ref={ref} autoPlay playsInline className="sr-only" />
}

function formatCallDuration(seconds: number): string {
  const h = Math.floor(seconds / 3600)
  const m = Math.floor((seconds % 3600) / 60)
  const s = seconds % 60
  const mm = String(m).padStart(2, '0')
  const ss = String(s).padStart(2, '0')
  // Hour-scale calls switch to h:mm:ss so mm:ss ambiguity ("125:30") never appears.
  return h > 0 ? `${h}:${mm}:${ss}` : `${mm}:${ss}`
}

export function CallOverlay({ call, peerLabel, className }: CallOverlayProps) {
  const t = useTranslations('modules.messenger')
  const {
    phase,
    media,
    error,
    turnConfigured,
    localStream,
    remoteStream,
    audioEnabled,
    videoEnabled,
    screenSharing,
    acceptCall,
    rejectCall,
    hangup,
    toggleAudio,
    toggleVideo,
    shareScreen,
    stopScreenShare,
    listMediaDevices,
    selectInputDevice,
  } = call

  const [minimized, setMinimized] = useState(false)
  const [inputs, setInputs] = useState<MediaDeviceInfo[]>([])

  useEffect(() => {
    if (phase === 'idle' || phase === 'ended' || phase === 'incoming') {
      setInputs([])
      return
    }
    void listMediaDevices().then((devices) => {
      setInputs(devices.filter((device) => device.kind === 'audioinput' || device.kind === 'videoinput'))
    })
  }, [listMediaDevices, phase])

  // Connected-phase duration clock (mm:ss) — local-only, resets on every new call.
  const connectedAtRef = useRef<number | null>(null)
  const [elapsedSeconds, setElapsedSeconds] = useState(0)

  useEffect(() => {
    if (phase === 'connected') {
      if (!connectedAtRef.current) connectedAtRef.current = Date.now()
      const started = connectedAtRef.current
      const id = window.setInterval(() => {
        setElapsedSeconds(Math.floor((Date.now() - started) / 1000))
      }, 1000)
      return () => {
        window.clearInterval(id)
      }
    }
    connectedAtRef.current = null
    setElapsedSeconds(0)
  }, [phase])

  // A fresh call always starts expanded.
  useEffect(() => {
    if (phase === 'idle') setMinimized(false)
  }, [phase])

  if (phase === 'idle') return null

  const statusLabel =
    phase === 'outgoing'
      ? t('callRinging')
      : phase === 'incoming'
        ? t('callIncoming')
        : phase === 'connecting'
          ? t('callConnecting')
          : phase === 'reconnecting'
            ? t('callReconnecting')
            : phase === 'connected'
              ? t('callConnected')
              : t('callEnded')

  const elapsedLabel = formatCallDuration(elapsedSeconds)
  const statusText =
    phase === 'connected' ? `${statusLabel} · ${elapsedLabel}` : statusLabel

  /** Shared element: remote audio must attach in both expanded and minimized layouts. */
  const remoteAudio = <RemoteAudio stream={remoteStream} />

  const onToggleScreenShare = () => {
    if (screenSharing) {
      void stopScreenShare()
      return
    }
    void shareScreen().then((result) => {
      if (!result.ok && result.error) {
        toast({
          title: t('actionFailed'),
          description: result.error,
          variant: 'destructive',
        })
      }
    })
  }

  if (minimized && phase !== 'incoming') {
    return (
      <>
        {remoteAudio}
        <div
          className={cn(
            'fixed bottom-4 right-4 z-[60] flex items-center gap-3 rounded-xl border bg-background/95 p-3 shadow-lg backdrop-blur',
            className,
          )}
          role="dialog"
          aria-label={t('callTitle')}
        >
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-emerald-600/15 text-emerald-600">
            {media === 'video' ? (
              <Video size={22} color="#059669" strokeWidth={2.25} absoluteStrokeWidth aria-hidden />
            ) : (
              <Phone size={22} color="#059669" strokeWidth={2.25} absoluteStrokeWidth aria-hidden />
            )}
          </div>
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold">{peerLabel}</p>
            <p className="truncate text-xs text-muted-foreground">{statusText}</p>
          </div>
          <CallRoundButton tone="neutral" label={t('callRestore')} onClick={() => setMinimized(false)}>
            <Maximize2 size={22} color="#ffffff" strokeWidth={2.25} absoluteStrokeWidth aria-hidden />
          </CallRoundButton>
          <CallRoundButton
            tone="end"
            label={t('callHangup')}
            onClick={() => void hangup()}
            disabled={phase === 'ended'}
          >
            <PhoneOff size={22} color="#ffffff" strokeWidth={2.25} absoluteStrokeWidth aria-hidden />
          </CallRoundButton>
        </div>
      </>
    )
  }

  return (
    <>
      {remoteAudio}
      <div
        className={cn(
          'fixed inset-0 z-[60] flex flex-col bg-zinc-950 text-zinc-50',
          className,
        )}
        role="dialog"
        aria-modal="true"
        aria-label={t('callTitle')}
      >
        <div className="relative flex min-h-0 flex-1 flex-col items-center justify-center">
          {media === 'video' && remoteStream ? (
            <MediaPreview
              stream={remoteStream}
              className="absolute inset-0 h-full w-full object-cover"
            />
          ) : (
            <div className="flex flex-col items-center gap-3 px-6 text-center">
              <div className="flex h-24 w-24 items-center justify-center rounded-full bg-zinc-800 text-3xl font-semibold">
                {peerLabel.slice(0, 1).toUpperCase() || '?'}
              </div>
              <h2 className="text-xl font-semibold">{peerLabel}</h2>
              <p className="text-sm text-zinc-400">{statusText}</p>
            </div>
          )}

          {media === 'video' && localStream && (
            <MediaPreview
              stream={localStream}
              muted
              mirror={!screenSharing}
              className="absolute bottom-28 right-4 h-36 w-28 rounded-lg border border-zinc-700 object-cover shadow-lg"
            />
          )}

          {media === 'video' && remoteStream && (
            <div className="absolute left-0 right-0 top-0 bg-gradient-to-b from-black/60 to-transparent px-4 py-6 text-center">
              <h2 className="text-lg font-semibold">{peerLabel}</h2>
              <p className="text-xs text-zinc-300">{statusText}</p>
            </div>
          )}

          {phase !== 'incoming' && (
            <div className="absolute right-4 top-4">
              <CallRoundButton tone="neutral" label={t('callMinimize')} onClick={() => setMinimized(true)}>
                <Minimize2 size={22} color="#ffffff" strokeWidth={2.25} absoluteStrokeWidth aria-hidden />
              </CallRoundButton>
            </div>
          )}
        </div>

        {/* Controllers above the overlay surface itself — never occluded. */}
        <div className="relative z-[70] shrink-0 space-y-3 px-4 pb-10 pt-4">
          {error && (
            <p className="text-center text-sm text-red-400" role="alert">
              {error}
            </p>
          )}
          {turnConfigured === false && phase === 'connected' && (
            <p className="text-center text-xs text-amber-400">{t('callTurnMissing')}</p>
          )}

          {phase === 'incoming' ? (
            <div className="flex items-center justify-center gap-6">
              <CallRoundButton tone="end" label={t('callReject')} onClick={() => void rejectCall()}>
                <PhoneOff size={26} color="#ffffff" strokeWidth={2.25} absoluteStrokeWidth aria-hidden />
              </CallRoundButton>
              <CallRoundButton tone="answer" label={t('callAccept')} onClick={() => void acceptCall()}>
                <Phone size={26} color="#ffffff" strokeWidth={2.25} absoluteStrokeWidth aria-hidden />
              </CallRoundButton>
            </div>
          ) : (
            <div className="flex flex-col items-center gap-3">
              {inputs.length > 0 && (
                <div className="flex w-full max-w-sm flex-col gap-2">
                  {(['audioinput', 'videoinput'] as const).map((kind) => {
                    const options = inputs.filter((device) => device.kind === kind && device.deviceId)
                    if (options.length === 0) return null
                    return (
                      <select
                        key={kind}
                        aria-label={kind === 'audioinput' ? t('callAudio') : t('callVideo')}
                        className="w-full rounded-full bg-zinc-800 px-3 py-1.5 text-xs text-white"
                        defaultValue=""
                        onChange={(event) => {
                          if (!event.target.value) return
                          void selectInputDevice(kind, event.target.value).catch(() => {})
                        }}
                      >
                        <option value="">{kind === 'audioinput' ? t('callAudio') : t('callVideo')}</option>
                        {options.map((device) => (
                          <option key={device.deviceId} value={device.deviceId}>
                            {device.label || device.deviceId}
                          </option>
                        ))}
                      </select>
                    )
                  })}
                </div>
              )}
            <div className="flex items-center justify-center gap-4">
              <CallRoundButton
                tone={audioEnabled ? 'neutral' : 'end'}
                label={audioEnabled ? t('callMute') : t('callUnmute')}
                onClick={toggleAudio}
              >
                {audioEnabled ? (
                  <Mic size={22} color="#ffffff" strokeWidth={2.25} absoluteStrokeWidth aria-hidden />
                ) : (
                  <MicOff size={22} color="#ffffff" strokeWidth={2.25} absoluteStrokeWidth aria-hidden />
                )}
              </CallRoundButton>

              {media === 'video' && phase === 'connected' && (
                <CallRoundButton
                  tone={screenSharing ? 'answer' : 'neutral'}
                  label={screenSharing ? t('callStopShareScreen') : t('callShareScreen')}
                  onClick={() => void onToggleScreenShare()}
                >
                  {screenSharing ? (
                    <MonitorOff size={22} color="#ffffff" strokeWidth={2.25} absoluteStrokeWidth aria-hidden />
                  ) : (
                    <MonitorUp size={22} color="#ffffff" strokeWidth={2.25} absoluteStrokeWidth aria-hidden />
                  )}
                </CallRoundButton>
              )}

              {media === 'video' && (
                <CallRoundButton
                  tone={videoEnabled ? 'neutral' : 'end'}
                  label={videoEnabled ? t('callStopVideo') : t('callStartVideo')}
                  onClick={toggleVideo}
                >
                  {videoEnabled ? (
                    <Video size={22} color="#ffffff" strokeWidth={2.25} absoluteStrokeWidth aria-hidden />
                  ) : (
                    <VideoOff size={22} color="#ffffff" strokeWidth={2.25} absoluteStrokeWidth aria-hidden />
                  )}
                </CallRoundButton>
              )}

              <CallRoundButton
                tone="end"
                label={t('callHangup')}
                onClick={() => void hangup()}
                disabled={phase === 'ended'}
              >
                <PhoneOff size={26} color="#ffffff" strokeWidth={2.25} absoluteStrokeWidth aria-hidden />
              </CallRoundButton>
            </div>
            </div>
          )}
        </div>
      </div>
    </>
  )
}
