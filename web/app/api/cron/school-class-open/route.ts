/**
 * Cron: Go to class for classes that started in the last 10 minutes.
 * Schedule: every 5 minutes. Deduped per student per class.
 */
import { NextRequest, NextResponse, connection } from 'next/server'
import { notifyDueClasses } from '@/features/school/go-to-class'

export async function GET(request: NextRequest) {
  await connection()
  const cronSecret = process.env.CRON_SECRET
  const authHeader = request.headers.get('authorization')
  if (cronSecret && authHeader !== `Bearer ${cronSecret}`) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }
  try {
    const result = await notifyDueClasses()
    return NextResponse.json({ success: true, ...result, timestamp: new Date().toISOString() })
  } catch (error) {
    console.error('[cron] school-class-open', error)
    return NextResponse.json({ success: false, error: 'Class open cron failed' }, { status: 500 })
  }
}

export async function POST(request: NextRequest) {
  return GET(request)
}
