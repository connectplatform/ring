import { NextRequest, NextResponse, connection } from 'next/server'
import { z } from 'zod'
import { auth } from '@/auth'
import { ConversationService } from '@/features/chat/services/conversation-service'
import { classRoomName, conversationRoomName } from '@/features/calls/livekit/room-name'
import { mintGroupRoomToken } from '@/features/calls/livekit/mint-room-token'
import { canJoinClassRoom } from '@/features/school/class-room-access'
import { notifyTeacherOpenedClass } from '@/features/school/go-to-class'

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
  } else {
    const classId = parsed.data.classId || ''
    const allowed = await canJoinClassRoom(classId, userId)
    if (!allowed) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
    }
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
  })

  return NextResponse.json({
    success: true,
    data: { token, url, room },
  })
}
