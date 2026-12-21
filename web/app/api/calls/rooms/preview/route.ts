import { NextRequest, NextResponse, connection } from 'next/server'
import { z } from 'zod'
import { auth } from '@/auth'
import { RoomServiceClient } from 'livekit-server-sdk'
import { ConversationService } from '@/features/chat/services/conversation-service'
import { classRoomName, conversationRoomName } from '@/features/calls/livekit/room-name'
import { mintGroupRoomToken } from '@/features/calls/livekit/mint-room-token'
import { canJoinClassRoom } from '@/features/school/class-room-access'

const bodySchema = z
  .object({
    conversationId: z.string().min(8).max(128).optional(),
    classId: z.string().min(8).max(128).optional(),
  })
  .refine((value) => Boolean(value.conversationId) !== Boolean(value.classId), {
    message: 'Provide a conversation or a class',
  })

const conversationService = new ConversationService()

function httpUrl(liveKitUrl: string) {
  return liveKitUrl.replace(/^ws/i, 'http')
}

/** Subscribe-only look at a room that already exists. Does not create the room. */
export async function POST(request: NextRequest) {
  await connection()
  const session = await auth()
  const userId = session?.user?.id?.trim()
  if (!userId) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const parsed = bodySchema.safeParse(await request.json().catch(() => null))
  if (!parsed.success) return NextResponse.json({ error: 'Invalid body' }, { status: 400 })

  let room: string
  try {
    room = parsed.data.conversationId
      ? conversationRoomName(parsed.data.conversationId)
      : classRoomName(parsed.data.classId || '')
  } catch {
    return NextResponse.json({ error: 'Invalid id' }, { status: 400 })
  }

  if (parsed.data.conversationId) {
    const conversation = await conversationService.getConversationById(parsed.data.conversationId, userId)
    if (!conversation) return NextResponse.json({ error: 'Not found' }, { status: 404 })
    if (!conversation.participants.some((participant) => participant.userId === userId)) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
    }
  } else if (!(await canJoinClassRoom(parsed.data.classId || '', userId))) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  }

  const url = process.env.LIVEKIT_URL?.trim()
  const apiKey = process.env.LIVEKIT_API_KEY?.trim()
  const apiSecret = process.env.LIVEKIT_API_SECRET?.trim()
  if (!url || !apiKey || !apiSecret) {
    return NextResponse.json({ error: 'LiveKit is not configured' }, { status: 503 })
  }

  const empty = { live: false, minutes: 0, participants: 0, token: null as string | null, url, room }
  try {
    const service = new RoomServiceClient(httpUrl(url), apiKey, apiSecret)
    const rooms = await service.listRooms([room])
    const found = rooms[0]
    if (!found) return NextResponse.json({ success: true, data: empty })
    const people = await service.listParticipants(room)
    const participants = people.filter((person) => !person.identity.startsWith('preview-')).length
    const created = Number(found.creationTime ?? 0)
    const minutes = created > 0 ? Math.max(0, Math.floor(Date.now() / 1000 - created) / 60) : 0
    const token = await mintGroupRoomToken({
      apiKey,
      apiSecret,
      identity: `preview-${userId}`,
      name: 'Preview',
      room,
      canPublish: false,
    })
    return NextResponse.json({
      success: true,
      data: { live: true, minutes: Math.floor(minutes), participants, token, url, room },
    })
  } catch {
    return NextResponse.json({ success: true, data: empty })
  }
}
