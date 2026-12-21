import { NextRequest, NextResponse, connection } from 'next/server'
import { z } from 'zod'
import { auth } from '@/auth'
import { findActiveEntityById } from '@/features/entities/services/entity-repository'
import { vendorEntityOwnedBy } from '@/features/store/lib/vendor-mcp'
import { runVendorDraftTurn } from '@/features/store/services/vendor-draft-agent'

const draftSchema = z.object({
  name: z.string().max(200).optional(),
  description: z.string().max(5000).optional(),
  longDescription: z.string().max(20000).optional(),
  price: z.string().max(40).optional(),
  category: z.string().max(80).optional(),
})

const postSchema = z.object({
  content: z.string().trim().min(1).max(4000),
  vendorEntityId: z.string().trim().min(1),
  draft: draftSchema.optional(),
  history: z
    .array(
      z.object({
        role: z.enum(['user', 'assistant']),
        content: z.string().max(2000),
      }),
    )
    .max(8)
    .optional(),
})

export async function POST(request: NextRequest) {
  await connection()
  try {
    const session = await auth()
    if (!session?.user?.id) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const body = await request.json().catch(() => ({}))
    const parsed = postSchema.safeParse(body)
    if (!parsed.success) {
      return NextResponse.json({ error: 'Invalid message' }, { status: 400 })
    }

    const owned = await vendorEntityOwnedBy(session.user.id, parsed.data.vendorEntityId)
    if (!owned) {
      return NextResponse.json({ error: 'Vendor store not found' }, { status: 403 })
    }

    const entity = await findActiveEntityById<{ name?: string }>(parsed.data.vendorEntityId)
    const result = await runVendorDraftTurn({
      ownerUserId: session.user.id,
      vendorEntityId: parsed.data.vendorEntityId,
      vendorName: entity?.name ? String(entity.name) : parsed.data.vendorEntityId,
      content: parsed.data.content,
      draft: parsed.data.draft || {},
      history: parsed.data.history || [],
    })

    return NextResponse.json({ success: true, ...result })
  } catch (error) {
    console.error('POST /api/vendor/draft-chat failed:', error)
    return NextResponse.json({ error: 'Draft assistant failed' }, { status: 500 })
  }
}
