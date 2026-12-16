import { NextRequest, NextResponse, connection } from 'next/server'
import { z } from 'zod'
import { auth } from '@/auth'
import { touchCallLive } from '@/lib/redis/call-live'

const bodySchema = z.object({
  callId: z.string().min(8).max(128),
})

/** POST /api/calls/live — refresh this participant's slot on the connected call. */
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
  const beat = await touchCallLive(parsed.data.callId, userId)
  return NextResponse.json({ success: true, data: beat })
}
