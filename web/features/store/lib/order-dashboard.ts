/** Buyer orders dashboard readers. Postgres order JSON plus public opportunity rows. */

export type ShipmentSnapshot = {
  number?: string
  status?: string
}

export const ORDER_MILESTONES = ['new', 'paid', 'processing', 'shipped', 'delivered'] as const

export type OrderMilestone = (typeof ORDER_MILESTONES)[number]

/** Index of the current milestone. Completed counts as delivered. Canceled is -1. */
export function orderMilestoneIndex(status: string | undefined): number {
  if (status === 'canceled' || status === 'cancelled') return -1
  if (status === 'completed' || status === 'delivered') return ORDER_MILESTONES.length - 1
  const index = ORDER_MILESTONES.indexOf(status as OrderMilestone)
  return index >= 0 ? index : 0
}

export type StatusLogIcon = 'receipt' | 'card' | 'package' | 'truck' | 'pin' | 'check' | 'x' | 'clock'

export type StatusLogEntry = {
  id: string
  at?: string
  icon: StatusLogIcon
  kind: 'placed' | 'payment' | 'status' | 'tracking'
  detail?: string
}

export function buildOrderStatusLog(input: {
  createdAt?: string
  status?: string
  payment?: { status?: string; paidAt?: string; method?: string }
  shipments?: Array<{ number?: string; status?: string; history?: Array<{ status?: string; date?: string }> }>
}): StatusLogEntry[] {
  const entries: StatusLogEntry[] = []
  if (input.createdAt) {
    entries.push({ id: 'placed', at: input.createdAt, icon: 'receipt', kind: 'placed' })
  }
  if (input.payment?.method || input.payment?.status) {
    const paid = input.payment.status === 'paid' || input.payment.status === 'refunded'
    entries.push({
      id: 'payment',
      at: input.payment.paidAt,
      icon: input.payment.status === 'failed' ? 'x' : paid ? 'check' : 'clock',
      kind: 'payment',
      detail: [input.payment.method, input.payment.status].filter(Boolean).join(' · '),
    })
  }
  const status = input.status
  if (status && status !== 'new') {
    const icon: StatusLogIcon =
      status === 'canceled' || status === 'cancelled'
        ? 'x'
        : status === 'shipped'
          ? 'truck'
          : status === 'delivered' || status === 'completed'
            ? 'pin'
            : status === 'paid'
              ? 'check'
              : 'package'
    entries.push({ id: `status-${status}`, icon, kind: 'status', detail: status })
  }
  for (const shipment of input.shipments || []) {
    const history = shipment.history || []
    if (history.length === 0 && (shipment.number || shipment.status)) {
      entries.push({
        id: `ship-${shipment.number || shipment.status}`,
        icon: 'truck',
        kind: 'tracking',
        detail: [shipment.number, shipment.status].filter(Boolean).join(' · '),
      })
    }
    history.forEach((entry, index) => {
      entries.push({
        id: `track-${shipment.number || 'ship'}-${index}`,
        at: entry.date,
        icon: 'pin',
        kind: 'tracking',
        detail: [entry.status, shipment.number].filter(Boolean).join(' · '),
      })
    })
  }
  return entries
}

export type OpportunityOffer = {
  id: string
  title: string
  type: string
  conditions: string | null
}

function asRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null
  return value as Record<string, unknown>
}

function text(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim() ? value.trim() : undefined
}

/** First warehouse shipment that already has a waybill or a carrier status. */
export function readBuyerShipment(order: Record<string, unknown>): ShipmentSnapshot | null {
  const shipments = asRecord(order.shipments)
  if (shipments) {
    for (const value of Object.values(shipments)) {
      const row = asRecord(value)
      if (!row) continue
      const number = text(row.number)
      const status = text(row.status)
      if (number || status) return { number, status }
    }
  }
  const legacy = asRecord(order.shipment)
  if (!legacy) return null
  const number = text(legacy.number)
  const status = text(legacy.status)
  if (!number && !status) return null
  return { number, status }
}

function conditionsText(conditions: unknown): string | null {
  if (typeof conditions === 'string' && conditions.trim()) return conditions.trim()
  if (Array.isArray(conditions)) {
    const lines = conditions.map((item) => text(item)).filter((item): item is string => Boolean(item))
    return lines.length ? lines.join(' · ') : null
  }
  const record = asRecord(conditions)
  if (!record) return null
  const lines = Object.values(record).map((item) => text(item)).filter((item): item is string => Boolean(item))
  return lines.length ? lines.join(' · ') : null
}

function promotionConditionsFrom(row: Record<string, unknown>): string | null {
  const vendor = asRecord(row.vendor)
  const promotion = asRecord(vendor?.promotion)
  if (!promotion) return null
  return conditionsText(promotion.conditions)
}

/** `opportunity.vendor.promotion.conditions`, including a nested `data` payload. */
export function readPromotionConditions(opportunity: Record<string, unknown>): string | null {
  return (
    promotionConditionsFrom(opportunity) ||
    promotionConditionsFrom(asRecord(opportunity.data) || {}) ||
    null
  )
}

export function readOpportunityOffer(row: unknown): OpportunityOffer | null {
  const item = asRecord(row)
  if (!item) return null
  const id = text(item.id)
  const title = text(item.title) || text(item.name)
  const type = text(item.type) || ''
  if (!id || !title) return null
  return { id, title, type, conditions: readPromotionConditions(item) }
}
