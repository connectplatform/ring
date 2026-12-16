/**
 * Cron Job: Cleanup Soft-Deleted Entities
 *
 * Hard-purges entities with status='deleted' that have passed the retention window
 * (ENTITY_DELETED_RETENTION_DAYS, default 90 days).
 *
 * Vercel Cron: registered in vercel.json as /api/cron/cleanup-entities-deleted (weekly).
 * On k3s, schedule the same path from a CronJob or any external scheduler.
 */

import { NextRequest, NextResponse } from 'next/server'
import { connection } from 'next/server'
import { ProcessConductor } from '@/lib/processes'
import { getPipelineDefinition } from '@/lib/processes/registry'

export async function GET(request: NextRequest) {
  await connection()

  try {
    // Authorization via CRON_SECRET
    const authHeader = request.headers.get('authorization')
    const cronSecret = process.env.CRON_SECRET

    if (cronSecret && authHeader !== `Bearer ${cronSecret}`) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const handler = getPipelineDefinition('cleanup-entities-deleted')?.handler
    if (!handler) {
      return NextResponse.json({ error: 'Pipeline not registered' }, { status: 500 })
    }

    const { result, run } = await ProcessConductor.recordRun('cleanup-entities-deleted', 'cron', handler)
    if (run.status === 'error') {
      return NextResponse.json(
        {
          success: false,
          error: run.error,
          runId: run.id,
          timestamp: new Date().toISOString(),
        },
        { status: 500 }
      )
    }

    const payload = result as { purged?: number; skipped?: number; duration?: number; note?: string }
    console.log(`Cron: ${payload.note ?? `Purged ${payload.purged ?? 0} entities in ${payload.duration ?? 0}ms`}`)

    return NextResponse.json({
      ...(result as object),
      runId: run.id,
      timestamp: new Date().toISOString(),
    })
  } catch (error) {
    console.error('Cron: Entities-deleted cleanup failed:', error)
    return NextResponse.json(
      {
        success: false,
        error: error instanceof Error ? error.message : 'Unknown error',
        timestamp: new Date().toISOString(),
      },
      { status: 500 }
    )
  }
}
