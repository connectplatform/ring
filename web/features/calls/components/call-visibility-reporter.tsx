'use client'

import { useEffect } from 'react'
import { useSession } from 'next-auth/react'

/** Tells the server whether this tab is the one the user can see. */
export function CallVisibilityReporter() {
  const { data } = useSession()
  const userId = data?.user?.id

  useEffect(() => {
    if (!userId) return
    let stopped = false
    const send = (visible: boolean) => {
      if (stopped) return
      void fetch('/api/calls/visible', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ visible }),
      }).catch(() => {})
    }
    const report = () => {
      const visible = document.visibilityState === 'visible'
      send(visible)
      if (!visible || !navigator.serviceWorker) return
      void navigator.serviceWorker.getRegistration().then((registration) => {
        void registration?.getNotifications().then((notes) => {
          for (const note of notes) {
            const type = (note.data as { type?: string } | undefined)?.type
            if (type === 'call_invite' || type === 'room_open' || type === 'go_to_class') note.close()
          }
        })
      })
    }
    report()
    const timer = window.setInterval(report, 15_000)
    document.addEventListener('visibilitychange', report)
    return () => {
      stopped = true
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', report)
      send(false)
    }
  }, [userId])

  return null
}
