import { NextRequest, NextResponse, connection } from 'next/server'
import { z } from 'zod'
import { auth } from '@/auth'
import { ConversationService } from '@/features/chat/services/conversation-service'
import { classRoomName, conversationRoomName } from '@/features/calls/livekit/room-name'
import { mintGroupRoomToken } from '@/features/calls/livekit/mint-room-token'
import { canJoinClassRoom, isClassTeacher } from '@/features/school/class-room-access'
import { notifyTeacherOpenedClass } from '@/features/school/go-to-class'
import { publishToUserTunnel } from '@/lib/tunnel/publisher'
import { readUserVisibility } from '@/lib/redis/user-visible'
import { createNotification } from '@/features/notifications/services/notification-service'
import {
  NotificationChannel,
  NotificationPriority,
  NotificationType,
} from '@/features/notifications/types'
import { setNxPx } from '@/lib/redis/set-nx'

const bodySchema = z
  .object({
    conversationId: z.string().min(8).max(128).optional(),
    classId: z.string().min(8).max(128).optional(),
  })
  .refine((value) => Boolean(value.conversationId) !== Boolean(value.classId), {
    message: 'Provide a conversation or a class',
  })

const conversationService = new ConversationService()

/**
 * POST /api/calls/rooms
 * LiveKit join token. Direct and group threads share `conv-{id}`.
 * A class uses `class-{id}`. CALL_INVITE push stays on the invite route.
 */
export async function POST(request: NextRequest) {
  await connection()

  const session = await auth()
  const userId = session?.user?.id?.trim()
  if (!userId) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  const parsed = bodySchema.safeParse(await request.json().catch(() => null))
  if (!parsed.success) {
    return NextResponse.json({ error: 'Invalid body' }, { status: 400 })
  }

  let room: string
  try {
    room = parsed.data.conversationId
      ? conversationRoomName(parsed.data.conversationId)
      : classRoomName(parsed.data.classId || '')
  } catch {
    return NextResponse.json({ error: 'Invalid id' }, { status: 400 })
  }

  let canPublish = true
  let role: 'teacher' | 'student' | 'member' = 'member'
  let cameraOnly = false
  if (parsed.data.conversationId) {
    const conversation = await conversationService.getConversationById(
      parsed.data.conversationId,
      userId,
    )
    if (!conversation) {
      return NextResponse.json({ error: 'Not found' }, { status: 404 })
    }
    if (!conversation.participants.some((p) => p.userId === userId)) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
    }
    if (conversation.type === 'group') {
      void notifyGroupRoomOpen(conversation.id, conversation.participants, userId, session.user?.name)
    }
  } else {
    const classId = parsed.data.classId || ''
    const allowed = await canJoinClassRoom(classId, userId)
    if (!allowed) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
    }
    canPublish = true
    role = (await isClassTeacher(classId, userId)) ? 'teacher' : 'student'
    cameraOnly = role === 'student'
    void notifyTeacherOpenedClass(classId, userId)
  }

  const url = process.env.LIVEKIT_URL?.trim()
  const apiKey = process.env.LIVEKIT_API_KEY?.trim()
  const apiSecret = process.env.LIVEKIT_API_SECRET?.trim()
  if (!url || !apiKey || !apiSecret) {
    return NextResponse.json({ error: 'LiveKit is not configured' }, { status: 503 })
  }

  const token = await mintGroupRoomToken({
    apiKey,
    apiSecret,
    identity: userId,
    name: session?.user?.name?.trim() || 'Member',
    room,
    canPublish,
    cameraOnly,
    attributes: role === 'member' ? undefined : { role },
  })

  return NextResponse.json({
    success: true,
    data: {
      token,
      url,
      room,
      canPublish,
      role,
      publishAudio: role !== 'student',
      publishVideo: true,
    },
  })
}

/** One quiet notice per room per two minutes. Not a ringing call-invite. */
async function notifyGroupRoomOpen(
  conversationId: string,
  participants: { userId: string }[],
  fromUserId: string,
  fromUserName?: string | null,
) {
  const { claimed } = await setNxPx(`room-notice:${conversationId}`, 120_000)
  if (!claimed) return
  await Promise.all(
    participants
      .filter((participant) => participant.userId !== fromUserId)
      .map(async (participant) => {
        await publishToUserTunnel(participant.userId, 'calls:incoming', {
          callId: conversationId,
          conversationId,
          fromUserId,
          fromUserName: fromUserName?.trim() || 'Member',
          media: 'video',
          reason: 'room-open',
        }).catch(() => {})
        const visibility = await readUserVisibility(participant.userId)
        const { getTunnelHub } = await import('@/lib/tunnel/hub')
        const connected = getTunnelHub().isUserConnected(participant.userId)
        if (visibility === 'visible' || (visibility === 'unknown' && connected)) return
        await createNotification({
          userId: participant.userId,
          type: NotificationType.ROOM_OPEN,
          priority: NotificationPriority.HIGH,
          title: `${fromUserName?.trim() || 'Someone'} opened a room`,
          body: 'Join the video room',
          data: {
            actionUrl: `/messages?c=${conversationId}`,
            metadata: { kind: 'room_open', conversationId },
          },
          channels: [NotificationChannel.PUSH, NotificationChannel.IN_APP],
          actionText: 'Join',
          actionUrl: `/messages?c=${conversationId}`,
        }).catch(() => {})
      }),
  )
}
