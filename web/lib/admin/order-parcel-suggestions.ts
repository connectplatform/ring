import { db } from '@/lib/database'
import { ZERO_WAREHOUSE_ID } from '@/features/store/constants/stock'
import { parcelForGroup } from '@/features/store/services/fulfillment-ledger'
import type { AdminOrderDto, AdminWarehouseShipmentDto } from '@/lib/admin/admin-list-dto'

type Suggested = NonNullable<AdminWarehouseShipmentDto['suggested']>

async function shippingByProduct(ids: string[]) {
  const facts = new Map<string, { weight?: string | null; dimensions?: string | null }>()
  await Promise.all(
    ids.map(async (id) => {
      const row = await db().findDocById<Record<string, unknown>>('store_products', id)
      const shipping =
        row.success && row.data && typeof row.data.shipping === 'object'
          ? (row.data.shipping as { weight?: string; dimensions?: string })
          : undefined
      facts.set(id, {
        weight: shipping?.weight ?? null,
        dimensions: shipping?.dimensions ?? null,
      })
    }),
  )
  return facts
}

function suggestionFor(
  shipment: AdminWarehouseShipmentDto,
  order: AdminOrderDto,
  facts: Map<string, { weight?: string | null; dimensions?: string | null }>,
): Suggested | undefined {
  if (shipment.parcel) return undefined
  const lines = (order.items || []).filter(
    (item) => (item.fulfillmentWarehouseId || ZERO_WAREHOUSE_ID) === shipment.warehouseId,
  )
  const decision = parcelForGroup(
    lines.map((item) => facts.get(item.productId || '') || { weight: null, dimensions: null }),
  )
  if (decision.parcel) {
    return {
      weight: decision.parcel.weight,
      length: decision.parcel.length,
      width: decision.parcel.width,
      height: decision.parcel.height,
    }
  }
  if (decision.suggestedWeight) return { weight: decision.suggestedWeight }
  return undefined
}

/** Prefill empty parcel fields from product shipping strings. Never invents a default size. */
export async function withSuggestedParcels(orders: AdminOrderDto[]): Promise<AdminOrderDto[]> {
  const ids = new Set<string>()
  for (const order of orders) {
    for (const item of order.items || []) {
      if (item.productId) ids.add(item.productId)
    }
  }
  const facts = await shippingByProduct([...ids])
  return orders.map((order) => ({
    ...order,
    shipments: (order.shipments || []).map((shipment) => {
      const suggested = suggestionFor(shipment, order, facts)
      return suggested ? { ...shipment, suggested } : shipment
    }),
  }))
}
