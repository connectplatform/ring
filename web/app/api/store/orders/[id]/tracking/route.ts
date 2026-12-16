import { NextRequest, NextResponse, connection } from 'next/server'
import { auth } from '@/auth'
import { isPlatformAdmin } from '@/features/auth/user-role'
import { StoreOrdersService } from '@/features/store/services/orders-service'
import { readOrderShipments } from '@/features/store/services/fulfillment-ledger'
import { toBuyerOrderPayment } from '@/features/store/lib/buyer-order-view'

export async function GET(_req: NextRequest, context: { params: Promise<{ id: string }> }) {
  await connection()
  const { id } = await context.params
  const session = await auth()
  if (!session?.user?.id) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  const order = await StoreOrdersService.getOrderById(id)
  if (!order) return NextResponse.json({ error: 'Not found' }, { status: 404 })
  if (order.userId && order.userId !== session.user.id && !isPlatformAdmin(session.user.role)) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  }

  let source = order as unknown as Record<string, unknown>
  let trackingNote: string | undefined
  const hasWaybill = readOrderShipments(source).some((row) => row.number)
  if (hasWaybill) {
    try {
      const { refreshNovaPostTracking } = await import('@/lib/shipping/nova-post-shipment')
      await refreshNovaPostTracking(id)
      const { db } = await import('@/lib/database')
      const fresh = await db().findDocById<Record<string, unknown> & { id: string }>('orders', id)
      if (fresh.success && fresh.data) source = fresh.data
    } catch (error) {
      const message = error instanceof Error ? error.message : ''
      trackingNote =
        message === 'This order has no shipment number' || message.startsWith('Nova Post')
          ? message
          : 'Nova Post tracking is not available yet.'
    }
  }

  const shipments = readOrderShipments(source).map((row) => ({
    number: row.number,
    status: row.status,
    history: row.history || [],
    trackedAt: row.trackedAt,
  }))

  return NextResponse.json({
    id: order.id,
    status: source.status || order.status,
    createdAt: source.createdAt || order.createdAt,
    payment: toBuyerOrderPayment(source.payment),
    shipments,
    trackingNote,
  })
}
