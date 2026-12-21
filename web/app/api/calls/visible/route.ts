import { NextRequest, NextResponse, connection } from 'next/server'
import { z } from 'zod'
import { auth } from '@/auth'
import { writeUserVisibility } from '@/lib/redis/user-visible'

const bodySchema = z.object({ visible: z.boolean() })

/** The open tab says whether it is the one the user is looking at. */
export async function POST(request: NextRequest) {
  await connection()
  const session = await auth()
  const userId = session?.user?.id?.trim()
  if (!userId) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const parsed = bodySchema.safeParse(await request.json().catch(() => null))
  if (!parsed.success) return NextResponse.json({ error: 'Invalid body' }, { status: 400 })
  await writeUserVisibility(userId, parsed.data.visible)
  return NextResponse.json({ success: true })
}
