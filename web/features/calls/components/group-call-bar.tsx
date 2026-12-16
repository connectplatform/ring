'use client'

import { useState } from 'react'
import { useTranslations } from 'next-intl'
import { Video } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { ApiClientError } from '@/lib/api-client'
import { toast } from '@/hooks/use-toast'
import { requestConversationRoom } from '@/features/calls/livekit/request-room'
import { useCallSession } from '@/features/calls/providers/call-session-provider'

type GroupCallBarProps = {
  conversationId: string
}

/** Group threads join the room directly. Direct calls still ring with Accept and CALL_INVITE. */
export function GroupCallBar({ conversationId }: GroupCallBarProps) {
  const t = useTranslations('modules.messenger')
  const { setLiveKit } = useCallSession()
  const [joining, setJoining] = useState(false)

  async function join() {
    setJoining(true)
    try {
      const room = await requestConversationRoom(conversationId, 'video')
      if (!room) {
        toast({
          title: t('actionFailed'),
          description: t('roomUnavailable'),
          variant: 'destructive',
        })
        return
      }
      setLiveKit(room)
    } catch (error) {
      const unavailable = error instanceof ApiClientError && error.statusCode === 503
      toast({
        title: t('actionFailed'),
        description: unavailable
          ? t('roomUnavailable')
          : error instanceof Error
            ? error.message
            : t('roomUnavailable'),
        variant: 'destructive',
      })
    } finally {
      setJoining(false)
    }
  }

  return (
    <div className="flex shrink-0 items-center justify-end gap-2 border-b border-white/10 px-3 py-2">
      <Button type="button" size="sm" onClick={() => void join()} disabled={joining}>
        <Video className="mr-1.5 h-4 w-4" aria-hidden />
        {t('joinRoom')}
      </Button>
    </div>
  )
}
