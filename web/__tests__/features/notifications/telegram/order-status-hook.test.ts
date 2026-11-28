/**
 * @jest-environment node
 *
 * The status event fires from every order status path. Behavioural cases drive the real
 * callers against an in-memory db; a source guard proves no other code writes
 * `orders.status` around the single write path.
 */

import fs from 'fs'
import path from 'path'

jest.mock('server-only', () => ({}), { virtual: true })

type Json = Record<string, unknown>
const store: Record<string, Json> = {}
let failWrites = false

jest.mock('@/lib/database', () => ({
  db: () => ({
    findDocById: async (_c: string, id: string) => ({ success: true, data: store[id] ? { ...store[id] } : null }),
    readDoc: async (_c: string, id: string) => ({ success: true, data: store[id] ? { ...store[id] } : null }),
    updateDoc: async (_c: string, id: string, patch: Json) => {
      if (failWrites) return { success: false, error: new Error('down') }
      store[id] = { ...(store[id] || {}), ...patch }
      return { success: true, data: store[id] }
    },
  }),
}))
jest.mock('@/lib/ring-config-core', () => ({ getMainCurrencySymbol: () => 'UAH' }))
jest.mock('@/lib/logger', () => ({ logger: { info: jest.fn(), warn: jest.fn(), error: jest.fn() } }))
jest.mock('@/features/store/services/vendor-settlement', () => ({
  VendorSettlementService: { processSettlements: jest.fn() },
}))
jest.mock('@/features/store/services/inventory-sync', () => ({
  commitSaleForOrder: jest.fn(),
  releaseReservationsForOrder: jest.fn(),
  restoreStockForOrder: jest.fn(),
}))
jest.mock('@/lib/payments/payment-transaction-service', () => ({
  paymentTransactionService: { markPaid: jest.fn(async () => false) },
}))
jest.mock('@/features/refcodes/services/referral-reward-service', () => ({
  ReferralRewardService: { onOrderPaid: jest.fn() },
}))
jest.mock('@/auth', () => ({ auth: jest.fn(async () => ({ user: { id: 'admin1', role: 'admin' } })) }))
jest.mock('@/features/auth/user-role', () => ({ isPlatformAdmin: () => true }))
jest.mock('next/cache', () => ({ revalidatePath: jest.fn() }))
jest.mock('@/lib/shipping/nova-post-shipment', () => ({ ensureNovaPostShipment: jest.fn(async () => undefined) }))

import {
  onOrderStatusChanged,
  setDefaultOrderStatusListenersEnabled,
  type OrderStatusChangedEvent,
} from '@/features/store/lib/order-status-events'
import { StoreOrdersService } from '@/features/store/services/orders-service'
import { StorePaymentsService } from '@/features/store/services/payments-service'
import { fulfillStoreOrderPaid } from '@/lib/payments/conductor/fulfill-store-order-paid'
import { updateOrderStatus } from '@/app/_actions/admin-orders'

const flush = () => new Promise((r) => setTimeout(r, 10))
let events: OrderStatusChangedEvent[]
let off: () => void

beforeEach(() => {
  for (const k of Object.keys(store)) delete store[k]
  store.o1 = { id: 'o1', userId: 'u1', status: 'new', total: 10, items: [] }
  failWrites = false
  events = []
  setDefaultOrderStatusListenersEnabled(false)
  off = onOrderStatusChanged((e) => {
    events.push(e)
  })
})

afterEach(() => {
  off()
  setDefaultOrderStatusListenersEnabled(true)
})

function form(status: string) {
  const f = new FormData()
  f.set('orderId', 'o1')
  f.set('status', status)
  return f
}

describe('order status hook', () => {
  it('single write path emits (from, to) after the write', async () => {
    await StoreOrdersService.adminUpdateOrderStatus('o1', 'paid')
    await flush()
    expect(store.o1.status).toBe('paid')
    expect(events).toEqual([expect.objectContaining({ orderId: 'o1', from: 'new', to: 'paid' })])
  })

  it('does not emit when the status is unchanged or the write fails', async () => {
    store.o1.status = 'paid'
    await StoreOrdersService.adminUpdateOrderStatus('o1', 'paid')
    failWrites = true
    await StoreOrdersService.adminUpdateOrderStatus('o1', 'shipped')
    await flush()
    expect(events).toEqual([])
  })

  it('paid fulfillment (WayForPay, Stripe, PayPal, card, credit, token) emits paid', async () => {
    await fulfillStoreOrderPaid({
      orderId: 'o1',
      orderReference: 'ref1',
      amount: 10,
      currency: 'uah',
      rail: 'card',
      processor: 'wayforpay',
      processorPayload: {},
    } as Parameters<typeof fulfillStoreOrderPaid>[0])
    await flush()
    expect(events.map((e) => [e.from, e.to])).toEqual([['new', 'paid']])
  })

  it('legacy StorePaymentsService paid helpers go through the write path', async () => {
    await StorePaymentsService.markOrderPaidWayForPay('o1', 'wfp1', {})
    await flush()
    expect(store.o1.payment).toMatchObject({ method: 'wayforpay', status: 'paid' })
    expect(events.map((e) => e.to)).toEqual(['paid'])
  })

  it.each(['processing', 'shipped', 'completed', 'canceled'])(
    'admin (and vendor-facing) status edit to %s emits',
    async (status) => {
      store.o1.status = 'paid'
      const res = await updateOrderStatus(form(status))
      await flush()
      expect(res).toMatchObject({ success: true })
      expect(events.map((e) => [e.from, e.to])).toEqual([['paid', status]])
    },
  )

  it('a throwing listener never breaks the status write', async () => {
    const offBad = onOrderStatusChanged(() => {
      throw new Error('listener down')
    })
    const errSpy = jest.spyOn(console, 'error').mockImplementation(() => undefined)
    await expect(StoreOrdersService.adminUpdateOrderStatus('o1', 'canceled')).resolves.toBe(true)
    await flush()
    expect(events.map((e) => e.to)).toEqual(['canceled'])
    offBad()
    errSpy.mockRestore()
  })
})

describe('source guard: one write path for orders.status', () => {
  const root = path.resolve(__dirname, '../../../..')
  const dirs = ['app', 'lib', 'features', 'components']

  function walk(dir: string, out: string[] = []): string[] {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      if (entry.name === 'node_modules' || entry.name.startsWith('.')) continue
      const full = path.join(dir, entry.name)
      if (entry.isDirectory()) walk(full, out)
      else if (/\.(ts|tsx)$/.test(entry.name) && !/\.test\./.test(entry.name)) out.push(full)
    }
    return out
  }

  /** Top-level keys of the object literal that starts at `start` (a `{`). */
  function topLevelKeys(src: string, start: number): string[] {
    const keys: string[] = []
    let depth = 0
    let token = ''
    for (let i = start; i < src.length; i++) {
      const ch = src[i]
      if (ch === '{' || ch === '[' || ch === '(') depth++
      else if (ch === '}' || ch === ']' || ch === ')') {
        depth--
        if (depth === 0) break
      }
      if (depth === 1) {
        if (ch === ':' || ch === ',' || ch === '}') {
          const k = token.trim().replace(/^\.\.\..*/, '')
          if (ch === ':' && /^[A-Za-z_$][\w$]*$/.test(k)) keys.push(k)
          if (ch === ',' && /^[A-Za-z_$][\w$]*$/.test(k)) keys.push(k)
          token = ''
        } else if (ch !== '{') token += ch
      } else if (depth > 1) token = ''
    }
    return keys
  }

  it('only orders-service writes the status field on orders', () => {
    const offenders: string[] = []
    const re = /(?:updateDoc|\.update)\(\s*['"]orders['"]\s*,\s*[^,]+,\s*\{/g
    for (const dir of dirs) {
      for (const file of walk(path.join(root, dir))) {
        const src = fs.readFileSync(file, 'utf8')
        let m: RegExpExecArray | null
        while ((m = re.exec(src))) {
          const keys = topLevelKeys(src, m.index + m[0].length - 1)
          if (keys.includes('status')) offenders.push(path.relative(root, file))
        }
      }
    }
    expect(offenders.filter((f) => f !== path.join('features', 'store', 'services', 'orders-service.ts'))).toEqual([])
  })

  it('every known status path calls the single write path', () => {
    const callers = [
      'app/_actions/admin-orders.ts',
      'app/api/admin/orders/[id]/status/route.ts',
      'app/api/admin/status/route.ts',
      'app/api/mcp/v1/store/orders/[id]/status/route.ts',
      'app/api/store/checkout/route.ts',
      'app/api/store/orders/route.ts',
      'app/api/store/payments/[orderId]/status/route.ts',
      'lib/payments/conductor/fulfill-store-order-paid.ts',
      'features/store/services/payments-service.ts',
    ]
    for (const rel of callers) {
      expect([rel, fs.readFileSync(path.join(root, rel), 'utf8').includes('adminUpdateOrderStatus(')]).toEqual([rel, true])
    }
  })
})
