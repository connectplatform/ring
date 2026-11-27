import { NextRequest, NextResponse, connection } from 'next/server'
import { auth } from '@/auth'
import { getDatabaseService, initializeDatabase } from '@/lib/database'
import { getSharedPgPool } from '@/lib/database/shared-pg-pool'
import { logger } from '@/lib/logger'
import { resolveSessionUserRole, type UserRolesArray } from '@/features/auth/user-role'
import { canViewOpportunity } from '@/features/opportunities/lib/opportunity-visibility-filter'
import {
  appendPetitionSignature,
  isPetitionOpenForSigning,
  isPetitionOpportunity,
  opportunityBody,
  opportunityMetadata,
  readSignatureState,
} from '@/features/opportunities/services/sign-petition'

/**
 * POST /api/opportunities/[id]/sign
 * Records an authenticated resident's advisory signature on a civic petition opportunity.
 *
 * Gates: signed-in user, opportunity is a `civic_petition`, viewer may see it
 * (status, visibility, confidentiality, entity scope), and it is `active`.
 * The write is one atomic UPDATE (see sign-petition.ts), safe under concurrent signers.
 */
export async function POST(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  await connection()

  try {
    const session = await auth()
    if (!session?.user?.id) {
      return NextResponse.json({ error: 'Authentication required' }, { status: 401 })
    }
    const userId = session.user.id

    const { id } = await context.params
    if (!id) {
      return NextResponse.json({ error: 'Opportunity ID is required' }, { status: 400 })
    }

    await initializeDatabase()
    const db = getDatabaseService()
    const existingResult = await db.findById<Record<string, unknown>>('opportunities', id)

    if (!existingResult.success || !existingResult.data) {
      return NextResponse.json({ error: 'Opportunity not found' }, { status: 404 })
    }

    const rawDoc = existingResult.data as unknown as Record<string, unknown>
    const body = opportunityBody(rawDoc)
    const userRole = resolveSessionUserRole(session.user.role) as UserRolesArray
    const visibility = typeof body.visibility === 'string' ? body.visibility : undefined
    const organizationId = typeof body.organizationId === 'string' ? body.organizationId : undefined
    const entityAccessIds =
      visibility === 'entity'
        ? await (await import('@/features/entities/lib/entity-roles')).loadViewerEntityAccessIds(userId)
        : undefined

    const viewable = canViewOpportunity(
      {
        visibility,
        isConfidential: body.isConfidential === true,
        createdBy: typeof body.createdBy === 'string' ? body.createdBy : undefined,
        organizationId,
        status: typeof body.status === 'string' ? body.status : undefined,
      },
      { userRole, userId, entityAccessIds },
    )
    if (!viewable) {
      // Do not reveal hidden rows: same answer as a missing id.
      return NextResponse.json({ error: 'Opportunity not found' }, { status: 404 })
    }

    if (!isPetitionOpportunity(rawDoc)) {
      return NextResponse.json({ error: 'This opportunity is not a petition' }, { status: 400 })
    }

    const before = readSignatureState(opportunityMetadata(rawDoc))
    if (before.signedUserIds.includes(userId)) {
      return NextResponse.json(
        { success: true, alreadySigned: true, signatureCount: before.signatureCount, signatureTarget: before.signatureTarget },
        { status: 200 },
      )
    }

    if (!isPetitionOpenForSigning(rawDoc)) {
      return NextResponse.json({ error: 'This petition is not open for signatures' }, { status: 409 })
    }

    const pool = await getSharedPgPool()
    const updatedMetadata = await appendPetitionSignature(pool, id, userId)

    if (!updatedMetadata) {
      // Lost a race: either this user signed in a parallel request, or the
      // petition closed/changed between the read and the atomic write. Re-read.
      const fresh = await db.findById<Record<string, unknown>>('opportunities', id)
      const freshDoc = (fresh.success && fresh.data ? fresh.data : rawDoc) as unknown as Record<string, unknown>
      const state = readSignatureState(opportunityMetadata(freshDoc))
      if (state.signedUserIds.includes(userId)) {
        return NextResponse.json(
          { success: true, alreadySigned: true, signatureCount: state.signatureCount, signatureTarget: state.signatureTarget },
          { status: 200 },
        )
      }
      return NextResponse.json({ error: 'This petition is not open for signatures' }, { status: 409 })
    }

    const after = readSignatureState(updatedMetadata)
    return NextResponse.json(
      {
        success: true,
        alreadySigned: false,
        signatureCount: after.signatureCount,
        signatureTarget: after.signatureTarget,
      },
      { status: 200 },
    )
  } catch (error) {
    logger.error('api.opportunities.sign.error', {
      message: error instanceof Error ? error.message : String(error),
    })
    return NextResponse.json(
      { error: 'Unable to sign petition: Internal Server Error' },
      { status: 500 },
    )
  }
}
