'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { useTranslations } from 'next-intl'
import { EmbeddedConversation } from '@/features/chat/components/embedded-conversation'
import { requestClassRoom } from '@/features/calls/livekit/request-room'
import { useCallSession } from '@/features/calls/providers/call-session-provider'

export function SchoolLiveRoom({
  locale,
  classId,
  conversationId,
  teacherUserId,
  viewerUserId,
  sessions,
}: {
  locale: string
  classId: string | null
  conversationId: string | null
  teacherUserId: string
  viewerUserId: string
  sessions: Array<{ id: string; startsAt: string; durationMinutes: number; status: string; recordingUrl?: string }>
}) {
  const t = useTranslations('modules.messenger')
  const router = useRouter()
  const { setLiveKit } = useCallSession()
  const [note, setNote] = useState('')

  useEffect(() => {
    if (!classId) return
    let stopped = false
    const ping = () => {
      if (stopped) return
      void fetch('/api/school/presence', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ classId }),
      }).catch(() => {})
    }
    ping()
    const timer = window.setInterval(ping, 20_000)
    return () => {
      stopped = true
      window.clearInterval(timer)
    }
  }, [classId])

  async function joinClass() {
    if (!classId) return
    const room = await requestClassRoom(classId).catch(() => null)
    if (!room) {
      setNote(t('roomUnavailable'))
      return
    }
    setLiveKit(room)
  }

  async function officeHours() {
    const response = await fetch('/api/conversations', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        type: 'direct',
        participantIds: [viewerUserId, teacherUserId],
        metadata: { directUserId: teacherUserId },
      }),
    })
    if (!response.ok) {
      setNote(t('school.live.chatLater'))
      return
    }
    router.push(`/${locale}/messages`)
  }

  return (
    <div className="space-y-6">
      <ul className="space-y-3">
        {sessions.map((session) => {
          const recording = session.recordingUrl || ''
          return (
            <li key={session.id} className="rounded-xl border p-4">
              <p className="font-medium">{session.startsAt}</p>
              <p className="text-sm text-muted-foreground">
                {session.durationMinutes} {t('school.live.minutes')} · {session.status}
              </p>
              {recording ? (
                <a className="text-sm underline" href={recording}>
                  {t('school.live.recording')}
                </a>
              ) : null}
            </li>
          )
        })}
      </ul>
      {classId ? (
        <button type="button" onClick={() => void joinClass()} className="rounded bg-primary px-4 py-2 text-sm text-primary-foreground">
          {t('joinRoom')}
        </button>
      ) : null}
      {viewerUserId !== teacherUserId ? (
        <button type="button" onClick={officeHours} className="rounded bg-primary px-4 py-2 text-sm text-primary-foreground">
          {t('school.live.office')}
        </button>
      ) : null}
      {note ? <p className="text-sm text-muted-foreground">{note}</p> : null}
      {conversationId ? (
        <div className="h-[28rem] overflow-hidden rounded-xl border">
          <EmbeddedConversation conversationId={conversationId} userId={viewerUserId} />
        </div>
      ) : (
        <p className="text-sm text-muted-foreground">{t('school.live.chatLater')}</p>
      )}
    </div>
  )
}
