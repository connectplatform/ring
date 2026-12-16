/**
 * Store Orders Service
 *
 * Domain service for order lifecycle (create, list, status, payments).
 * React 19 cache() for read operations; no cache() for mutations.
 */

import { z } from 'zod'
import { cache } from 'react'
import { orderCreateSchema } from '@/lib/zod'
import { db } from '@/lib/database'
import type { Order, StoreOrder, StorePayment, VendorSettlement } from '@/features/store/types'
import { getMainCurrencySymbol } from '@/lib/ring-config-core'
import { emitOrderStatusChanged } from '@/features/store/lib/order-status-events'

type OrderRow = Order & Record<string, unknown> & { id: string }
type StoreOrderRow = StoreOrder & Record<string, unknown> & { id: string }

export const StoreOrdersService = {
  /**
   * Buyer order history, newest first. Offset paging: `lastVisible` is the next
   * offset as a string, or null when this page was the last one.
   */
  listOrdersForUser: cache(async (userId: string, opts?: { limit?: number; offset?: number }) => {
    try {
      const limit = Math.min(Math.max(opts?.limit ?? 50, 1), 100)
      const offset = Math.max(0, Math.floor(opts?.offset ?? 0))

      const result = await db().queryDocs<OrderRow>({
        collection: 'orders',
        filters: [{ field: 'userId', operator: '=', value: userId }],
        orderBy: [{ field: 'createdAt', direction: 'desc' }],
        pagination: { limit, offset }
      })

      if (!result.success) {
        return { items: [], lastVisible: null }
      }

      const items = result.data
      const lastVisible = items.length >= limit ? String(offset + items.length) : null
        
      return { items, lastVisible }
    } catch (error) {
      console.error('[StoreOrdersService] Error listing user orders:', error)
      throw new Error('Failed to retrieve user orders')
    }
  }),

  getOrderById: cache(async (id: string): Promise<Order | null> => {
    try {
      const result = await db().findDocById<OrderRow>('orders', id)
      if (!result.success || !result.data) return null
      
      return result.data as Order
    } catch (error) {
      console.error('[StoreOrdersService] Error getting order by ID:', error)
      throw new Error('Failed to retrieve order')
    }
  }),

  async createOrder(
    userId: string,
    data: z.infer<typeof orderCreateSchema>,
    referral?: { referralCode?: string; referrerUserId?: string; referrerWallet?: string },
    extras?: { curtainAttribution?: unknown },
  ) {
    try {
      const now = new Date().toISOString()
      const orderId = `order_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`
      const orderData = { 
        ...data, 
        userId, 
        status: data.status || 'new', 
        createdAt: now,
        ...(referral?.referralCode ? { referralCode: referral.referralCode } : {}),
        ...(referral?.referrerUserId ? { referrerUserId: referral.referrerUserId } : {}),
        ...(referral?.referrerWallet ? { referrerWallet: referral.referrerWallet } : {}),
        ...(extras?.curtainAttribution ? { curtainAttribution: extras.curtainAttribution } : {}),
      }
      
      const result = await db().createDoc('orders', orderData, { id: orderId })
      if (!result.success) {
        throw new Error('Failed to create order')
      }
      
      return { orderId }
    } catch (error) {
      console.error('[StoreOrdersService] Error creating order:', error)
      throw new Error('Failed to create order')
    }
  },

  listOrdersForVendor: cache(async (vendorEntityId: string, opts?: { limit?: number }) => {
    try {
      const limit = Math.min(Math.max(opts?.limit ?? 50, 1), 100)

      const result = await db().queryDocs<OrderRow>({
        collection: 'orders',
        orderBy: [{ field: 'createdAt', direction: 'desc' }],
        pagination: { limit: 200 },
      })

      if (!result.success) {
        return { items: [], lastVisible: null }
      }

      const items = result.data
        .filter((order) =>
          Array.isArray(order.vendorSettlements) &&
          (order.vendorSettlements as VendorSettlement[]).some(
            (s) => s.vendorId === vendorEntityId || (s as { vendorEntityId?: string }).vendorEntityId === vendorEntityId
          ),
        )
        .slice(0, limit)

      return { items, lastVisible: items.length > 0 ? items[items.length - 1].id : null }
    } catch (error) {
      console.error('[StoreOrdersService] Error listing vendor orders:', error)
      return { items: [], lastVisible: null }
    }
  }),

  adminListAllOrders: cache(async (opts?: {
    limit?: number
    offset?: number
    statusFilter?: 'new' | 'paid' | 'processing' | 'shipped' | 'completed' | 'canceled'
    /** Document-id cursor: page orders strictly older than the anchor order. */
    startAfter?: string
  }) => {
    try {
      const limit = Math.min(Math.max(opts?.limit ?? 50, 1), 100)
      const offset = Math.max(opts?.offset ?? 0, 0)

      const filters: { field: string; operator: string; value: unknown }[] = []
      if (opts?.statusFilter === 'canceled') {
        // Include legacy SalesBox spelling "cancelled"
        filters.push({ field: 'status', operator: 'in', value: ['canceled', 'cancelled'] })
      } else if (opts?.statusFilter) {
        filters.push({ field: 'status', operator: '=', value: opts.statusFilter })
      }

      // Cursor pagination (startAfter = last visible order id): resolve the
      // anchor order's createdAt, then fetch strictly older records. Falls
      // back to first-page semantics when the anchor is missing.
      if (opts?.startAfter) {
        try {
          const cursorResult = await db().findDocById('orders', opts.startAfter)
          const cursorCreatedAt = cursorResult.success
            ? (cursorResult.data as { createdAt?: string } | null)?.createdAt
            : null
          if (cursorCreatedAt) {
            filters.push({ field: 'createdAt', operator: '<', value: cursorCreatedAt })
          }
        } catch {
          // Cursor resolution failed — continue with first-page semantics.
        }
      }

      const result = await db().queryDocs<OrderRow>({
        collection: 'orders',
        filters,
        orderBy: [{ field: 'createdAt', direction: 'desc' }],
        pagination: { limit, offset },
      })

      if (!result.success) {
        return { items: [], lastVisible: null, hasMore: false, nextOffset: offset }
      }

      const items = result.data
      const lastVisible = items.length > 0 ? items[items.length - 1].id : null
      const hasMore = items.length >= limit
      const nextOffset = hasMore ? offset + items.length : offset

      return { items, lastVisible, hasMore, nextOffset }
    } catch (error) {
      console.error('[StoreOrdersService] Error listing all orders:', error)
      throw new Error('Failed to retrieve orders')
    }
  }),

  /**
   * Single write path for `orders.status` (despite the name, every status path uses it:
   * checkout cancel, paid fulfillment, payment status poll, admin action/APIs, MCP).
   * Emits `order.status.changed` after the write; listeners are async and never block.
   */
  /**
   * Drop an unpaid order that never counted a promo. Does not write status,
   * so no canceled Telegram is sent. Returns false when the promo was counted.
   */
  async removeUncountedUnpaidOrder(id: string): Promise<boolean> {
    const row = await db().findDocById<Record<string, unknown>>('orders', id)
    if (!row.success || !row.data) return true
    if (row.data.promoRedemptionCounted) return false
    const removed = await db().deleteDoc('orders', id)
    return removed.success !== false
  },

  async adminUpdateOrderStatus(id: string, status: 'new' | 'paid' | 'processing' | 'shipped' | 'completed' | 'canceled') {
    try {
      const prior = await db()
        .findDocById<OrderRow>('orders', id)
        .then((r) => (r.success && r.data ? String(r.data.status ?? '') : null))
        .catch(() => null)

      const write = await db().updateDoc('orders', id, {
        status,
        updatedAt: new Date().toISOString()
      })
      // Keep the historic contract (no throw on a soft write failure); only announce real writes.
      if (write?.success !== false) {
        void emitOrderStatusChanged(id, prior, status)
      }
      return true
    } catch (error) {
      console.error('[StoreOrdersService] Error updating order status:', error)
      throw new Error('Failed to update order status')
    }
  },

  async updateOrderPaymentStatus(id: string, paymentData: StorePayment) {
    try {
      await db().updateDoc('orders', id, {
        payment: paymentData,
        updatedAt: new Date().toISOString()
      })
      
      return true
    } catch (error) {
      console.error('[StoreOrdersService] Error updating order payment status:', error)
      throw new Error('Failed to update order payment status')
    }
  },

  async updateOrderSettlements(id: string, settlements: VendorSettlement[]) {
    try {
      await db().updateDoc('orders', id, {
        vendorSettlements: settlements,
        updatedAt: new Date().toISOString()
      })
      
      return true
    } catch (error) {
      console.error('[StoreOrdersService] Error updating order settlements:', error)
      throw new Error('Failed to update order settlements')
    }
  },

  getOrderWithPaymentDetails: cache(async (id: string): Promise<StoreOrder | null> => {
    try {
      const result = await db().findDocById<StoreOrderRow>('orders', id)
      if (!result.success || !result.data) return null
      
      const orderData = { ...result.data } as StoreOrder
      
      if (!orderData.payment) {
        orderData.payment = {
          method: 'card',
          status: 'pending',
          amount: Number(orderData.total ?? 0),
          currency: String(
            (result.data as Record<string, unknown>).currency ?? getMainCurrencySymbol(),
          ),
        } satisfies StorePayment
      }
      
      return orderData
    } catch (error) {
      console.error('[StoreOrdersService] Error getting order with payment details:', error)
      throw new Error('Failed to retrieve order payment details')
    }
  })
}
