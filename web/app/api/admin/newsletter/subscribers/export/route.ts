import { NextRequest, NextResponse } from 'next/server'
import { connection } from 'next/server'
import { requireNewsletterAdmin } from '@/features/newsletter/lib/admin-route'
import { getNewsletterStore } from '@/features/newsletter/services/newsletter-store'
import { subscribersToCsv } from '@/features/newsletter/services/subscriber-service'
import type { SubscriberStatus } from '@/features/newsletter/types'

export async function GET(request: NextRequest) {
  await connection()
  const a = await requireNewsletterAdmin()
  if ('response' in a) return a.response
  const url = new URL(request.url)
  const rows = await getNewsletterStore().querySubscribers({
    status: (url.searchParams.get('status') as SubscriberStatus) || undefined,
    listId: url.searchParams.get('list') || undefined,
  })
  return new NextResponse(subscribersToCsv(rows), {
    headers: {
      'content-type': 'text/csv; charset=utf-8',
      'content-disposition': 'attachment; filename="newsletter-subscribers.csv"',
      'cache-control': 'no-store',
    },
  })
}
