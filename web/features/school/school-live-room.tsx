'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { useTranslations } from 'next-intl'
import { EmbeddedConversation } from '@/features/chat/components/embedded-conversation'
import { requestClassRoom } from '@/features/calls/livekit/request-room'
import { useCallSession } from '@/features/calls/providers/call-session-provider'

type LiveSessionRow = {
  id: string
  startsAt: string
  durationMinutes: number
  status: string
  recordingUrl?: string
}

export type SchoolLiveClassOption = {
  id: string
  title: string
  conversationId: string | null
  teacherUserId: string
  sessions: LiveSessionRow[]
}

export function SchoolLiveRoom({
  locale,
  defaultClassId,
  classes,
  viewerUserId,
}: {
  locale: string
  defaultClassId: string
  classes: SchoolLiveClassOption[]
  viewerUserId: string
}) {
  const t = useTranslations('modules.messenger')
  const router = useRouter()
  const { setLiveKit } = useCallSession()
  const [classId, setClassId] = useState(defaultClassId)
  const [note, setNote] = useState('')
  const selected = classes.find((schoolClass) => schoolClass.id === classId) ?? classes[0]
  const teacherUserId = selected?.teacherUserId ?? ''
  const conversationId = selected?.conversationId ?? null
  const sessions = selected?.sessions ?? []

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

  function chooseClass(nextId: string) {
    setClassId(nextId)
    setNote('')
    setLiveKit(null)
  }

  return (
    <div className="space-y-6">
      {classes.length > 1 ? (
        <label className="block text-sm">
          <span className="mb-1 block text-muted-foreground">{t('school.live.class')}</span>
          <select
            className="w-full rounded border bg-background px-3 py-2"
            value={selected?.id ?? ''}
            onChange={(event) => chooseClass(event.target.value)}
          >
            {classes.map((schoolClass) => (
              <option key={schoolClass.id} value={schoolClass.id}>
                {schoolClass.title}
              </option>
            ))}
          </select>
        </label>
      ) : null}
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
