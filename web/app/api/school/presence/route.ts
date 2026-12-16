import { NextRequest, NextResponse, connection } from 'next/server'
import { z } from 'zod'
import { auth } from '@/auth'
import { touchClassPresence } from '@/lib/school/class-presence'
import { canJoinClassRoom } from '@/features/school/class-room-access'

const bodySchema = z.object({
  classId: z.string().min(8).max(128),
})

/** POST /api/school/presence — the live page is open, so skip Go to class push. */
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
  const allowed = await canJoinClassRoom(parsed.data.classId, userId)
  if (!allowed) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  }
  await touchClassPresence(parsed.data.classId, userId)
  return NextResponse.json({ success: true })
}
