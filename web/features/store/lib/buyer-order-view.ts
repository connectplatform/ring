/**
 * Buyer-safe order view for /store/orders.
 *
 * Orders are JSONB documents. The payment object can carry PSP payloads, so the
 * buyer API only returns an allow-listed payment summary: rail, processor,
 * status, reference, masked card, amount, and paid time. Never signatures,
 * merchant keys, raw callbacks, or session secrets.
 */

export type BuyerOrderPayment = {
  method?: string
  processor?: string
  status?: string
  reference?: string
  cardLast4?: string
  cardType?: string
  paymentSystem?: string
  amount?: number
  currency?: string
  paidAt?: string
  failureReason?: string
  refundedAmount?: number
}

export type BuyerOrderLine = {
  productId: string
  name: string
  quantity: number
  unitPrice: number
  lineTotal: number
  currency?: string
  image?: string
}

function asRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null
  return value as Record<string, unknown>
}

function text(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim() ? value.trim() : undefined
}

function lineImage(item: Record<string, unknown>, product: Record<string, unknown> | null): string | undefined {
  const direct = text(item.image) || text(item.imageUrl) || text(item.thumbnail)
  if (direct) return direct
  const images = product?.images
  if (Array.isArray(images)) {
    const first = images[0]
    if (typeof first === 'string' && first.trim()) return first.trim()
    const row = asRecord(first)
    const fromRow = text(row?.url) || text(row?.src)
    if (fromRow) return fromRow
  }
  return text(product?.image) || text(product?.imageUrl)
}

function num(value: unknown): number | undefined {
  if (typeof value === 'number' && Number.isFinite(value)) return value
  if (typeof value === 'string' && value.trim()) {
    const parsed = Number(value)
    return Number.isFinite(parsed) ? parsed : undefined
  }
  return undefined
}

/** Allow-listed payment summary. Card numbers are reduced to the last 4 digits. */
export function toBuyerOrderPayment(payment: unknown): BuyerOrderPayment | undefined {
  const row = asRecord(payment)
  if (!row) return undefined
  const last4Raw = text(row.cardLast4)
  const cardLast4 = last4Raw ? last4Raw.replace(/\D/g, '').slice(-4) || undefined : undefined
  const out: BuyerOrderPayment = {
    method: text(row.method),
    processor: text(row.processor),
    status: text(row.status),
    reference:
      text(row.wayforpayOrderId) ||
      text(row.orderReference) ||
      text(row.cryptoTxHash) ||
      text(row.txHash) ||
      undefined,
    cardLast4,
    cardType: text(row.cardType),
    paymentSystem: text(row.paymentSystem),
    amount: num(row.amount),
    currency: text(row.currency),
    paidAt: text(row.paidAt),
    failureReason: text(row.failureReason),
    refundedAmount: num(row.refundedAmount),
  }
  for (const key of Object.keys(out) as Array<keyof BuyerOrderPayment>) {
    if (out[key] === undefined) delete out[key]
  }
  return out
}

/** Order line items with a resolved unit price and line total. */
export function readBuyerOrderLines(order: Record<string, unknown>): BuyerOrderLine[] {
  const items = Array.isArray(order.items) ? order.items : []
  const lines: BuyerOrderLine[] = []
  for (const raw of items) {
    const item = asRecord(raw)
    if (!item) continue
    const product = asRecord(item.product)
    const quantity = Math.max(0, num(item.quantity) ?? 0)
    const unitPrice = num(item.finalPrice) ?? num(item.price) ?? num(product?.price) ?? 0
    lines.push({
      productId: text(item.productId) || text(product?.id) || '',
      name: text(item.name) || text(product?.name) || '',
      quantity,
      unitPrice,
      lineTotal: num(item.lineTotal) ?? unitPrice * quantity,
      currency: text(item.currency),
      image: lineImage(item, product),
    })
  }
  return lines
}

/**
 * Strip server-only fields from an order before it reaches the buyer.
 * Keeps shipments, totals, and shipping info (the buyer's own data).
 */
export function toBuyerOrderRow(order: Record<string, unknown>): Record<string, unknown> {
  const {
    payment,
    vendorSettlements: _vendorSettlements,
    curtainAttribution: _curtainAttribution,
    referrerWallet: _referrerWallet,
    referrerUserId: _referrerUserId,
    ...rest
  } = order
  void _vendorSettlements
  void _curtainAttribution
  void _referrerWallet
  void _referrerUserId
  return {
    ...rest,
    payment: toBuyerOrderPayment(payment),
    lines: readBuyerOrderLines(order),
  }
}
