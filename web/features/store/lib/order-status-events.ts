/**
 * Order status change event (in process, fire and forget).
 *
 * `StoreOrdersService.adminUpdateOrderStatus` is the single write path for `orders.status`
 * (checkout cancel, WayForPay/Stripe/PayPal/card/credit/token paid, payment status poll,
 * admin action and admin APIs, MCP status route). It calls `emitOrderStatusChanged`
 * after a successful write, so channels never need calls sprinkled through routes.
 *
 * Listeners run after the current task and never throw into the caller. Default
 * listeners load lazily so the store write path stays light and tests stay mockable.
 */
export type OrderStatus = 'new' | 'paid' | 'processing' | 'shipped' | 'completed' | 'canceled'

export type OrderStatusChangedEvent = {
  orderId: string
  from: string | null
  to: OrderStatus
  at: string
}

export type OrderStatusListener = (event: OrderStatusChangedEvent) => Promise<unknown> | unknown

type DefaultListenerLoader = () => Promise<OrderStatusListener>

const extraListeners = new Set<OrderStatusListener>()

/** Lazily loaded channel listeners. Telegram buyer messages today; vendor (v1.1) later. */
const defaultLoaders: DefaultListenerLoader[] = [
  async () => (await import('@/features/notifications/channels/telegram/order-status-notifier')).onOrderStatusChanged,
]

let defaultsEnabled = true

/** Register an extra listener (tests, future channels). Returns an unsubscribe function. */
export function onOrderStatusChanged(listener: OrderStatusListener): () => void {
  extraListeners.add(listener)
  return () => {
    extraListeners.delete(listener)
  }
}

/** Test seam: turn the lazy default listeners off or on. */
export function setDefaultOrderStatusListenersEnabled(enabled: boolean): void {
  defaultsEnabled = enabled
}

async function dispatch(event: OrderStatusChangedEvent): Promise<void> {
  const listeners: OrderStatusListener[] = [...extraListeners]
  if (defaultsEnabled) {
    for (const load of defaultLoaders) {
      try {
        listeners.push(await load())
      } catch (error) {
        console.error('[order-status-events] listener load failed', {
          error: error instanceof Error ? error.message : String(error),
        })
      }
    }
  }
  await Promise.all(
    listeners.map(async (listener) => {
      try {
        await listener(event)
      } catch (error) {
        console.error('[order-status-events] listener failed', {
          orderId: event.orderId,
          to: event.to,
          error: error instanceof Error ? error.message : String(error),
        })
      }
    }),
  )
}

/**
 * Announce a status write. No-op when the status did not change. Returns the dispatch
 * promise for tests; production callers ignore it (non-blocking).
 */
export function emitOrderStatusChanged(
  orderId: string,
  from: string | null | undefined,
  to: OrderStatus,
): Promise<void> {
  const prior = typeof from === 'string' && from ? from : null
  if (!orderId || prior === to) return Promise.resolve()
  const event: OrderStatusChangedEvent = { orderId, from: prior, to, at: new Date().toISOString() }
  return new Promise<void>((resolve) => {
    setTimeout(() => {
      dispatch(event).then(resolve, () => resolve())
    }, 0)
  })
}
