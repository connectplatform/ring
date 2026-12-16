import { NextRequest, NextResponse, connection } from 'next/server'
import { auth } from '@/auth'
import { StoreOrdersService } from '@/features/store/services/orders-service'
import { REF_COOKIE_NAME } from '@/features/refcodes/constants'
import {
  getBuyerWalletAddresses,
  resolveOrderReferral,
} from '@/features/refcodes/services/attribution-service'
import { reserveInventoryForOrder, releaseReservationsForOrder } from '@/features/store/services/inventory-sync'
import { cartHoldOrderId } from '@/features/store/constants/stock'
import { logger } from '@/lib/logger'

/**
 * POST /api/store/checkout
 *
 * Canonical checkout entry: writes the `orders` collection via StoreOrdersService
 * (the same pipeline as /api/store/orders — attribution, payment conductor,
 * settlements, stock). The legacy adapter path wrote `store_orders`, which the
 * payment webhook never reads — orders created there were unpayable.
 */
export async function POST(req: NextRequest) {
  await connection()

  try {
    const session = await auth()
    if (!session?.user?.id) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const body = await req.json()
    const { items, info } = body || {}
    if (!items || !Array.isArray(items) || items.length === 0 || !info) {
      return NextResponse.json({ error: 'Invalid payload' }, { status: 400 })
    }

    const { quoteStoreOrder } = await import('@/features/store/services/store-quote')
    const quoted = await quoteStoreOrder({
      items: items.map((item: any) => ({
        productId: String(item.product?.id ?? item.productId ?? ''),
        quantity: Number(item.quantity) || 1,
      })),
      method: info.method || info.shippingMethod,
      promoCode: body?.promoCode || info.promoCode,
      userId: session.user.id,
      buyerEmail: info.email || session.user.email,
    })

    const isOfflineCheckout =
      !body?.payment?.method ||
      body?.payment?.method === 'cash' ||
      body?.payment?.method === 'cod' ||
      body?.payment?.method === 'invoice'

    const orderPayload = {
      items,
      subtotal: quoted.subtotal,
      discountAmount: quoted.discount,
      shippingCost: quoted.shipping,
      promoCode: quoted.appliedCode || undefined,
      ...(isOfflineCheckout && quoted.appliedCode && quoted.discount > 0
        ? { promoRedemptionCounted: true }
        : {}),
      total: quoted.total,
      ...(quoted.vendorSettlements.length ? { vendorSettlements: quoted.vendorSettlements } : {}),
      shippingInfo: {
        name: [info.firstName, info.lastName].filter(Boolean).join(' ') || info.name || '',
        phone: info.phone || '',
        address: info.address || '',
        city: info.city || '',
        postalCode: info.postalCode || '',
        country: info.country,
        email: info.email,
        notes: info.notes,
      },
    }

    const refCode = req.cookies.get(REF_COOKIE_NAME)?.value
    const buyerWallets = await getBuyerWalletAddresses(session.user.id)
    const referral = await resolveOrderReferral(session.user.id, refCode, buyerWallets)
    const { parseCurtainAttributionJson, mergeTouchLists, touchesFromUnknown } = await import(
      '@/features/curtain/lib/attribution-storage'
    )
    const { CURTAIN_ATTR_COOKIE } = await import('@/features/curtain/constants')
    const { verifyCurtainTouches } = await import('@/features/curtain/services/verify-touches')
    const curtainAttribution = await verifyCurtainTouches(
      mergeTouchLists(
        parseCurtainAttributionJson(req.cookies.get(CURTAIN_ATTR_COOKIE)?.value),
        touchesFromUnknown(body?.curtainAttribution),
      ),
    )

    const { stockRefusalMessage } = await import('@/features/store/services/warehouse-fulfillment')
    const refusal = await stockRefusalMessage(
      items.map((item: any) => ({
        productId: String(item.product?.id ?? item.productId ?? ''),
        quantity: Number(item.quantity) || 1,
        isPreorder: Boolean(item.isPreorder),
        digitalProduct: Boolean(item.product?.digitalProduct),
        instantDelivery: Boolean(item.product?.instantDelivery),
      })),
    )
    if (refusal) {
      return NextResponse.json({ error: refusal }, { status: 409 })
    }

    const { orderId } = await StoreOrdersService.createOrder(
      session.user.id,
      orderPayload as never,
      referral || undefined,
      curtainAttribution.length ? { curtainAttribution } : undefined,
    )
    if (isOfflineCheckout && quoted.appliedCode && quoted.discount > 0) {
      const { incrementPromoCodeRedemption } = await import('@/features/store/services/store-settings-service')
      await incrementPromoCodeRedemption(quoted.appliedCode).catch(() => undefined)
    }

    // Promote cart soft-holds → order holds: release cart_${userId}, then reserve for orderId.
    try {
      await releaseReservationsForOrder(cartHoldOrderId(session.user.id))
      const reservationItems = items.map((item: any) => ({
        productId: item.product?.id ?? item.productId,
        quantity: item.quantity || 1,
        isPreorder: Boolean(item.isPreorder),
        digitalProduct: Boolean(item.product?.digitalProduct),
        instantDelivery: Boolean(item.product?.instantDelivery),
      }))
      const { reserved, skipped } = await reserveInventoryForOrder(orderId, reservationItems)
      if (reserved.length > 0 || skipped.length > 0) {
        logger.info('Checkout: inventory reserved', {
          orderId,
          reserved: reserved.length,
          skippedDigitalOrPreorder: skipped.length,
        })
      }
    } catch (reservationError) {
      await releaseReservationsForOrder(orderId)
      const promoCounted = Boolean(isOfflineCheckout && quoted.appliedCode && quoted.discount > 0)
      if (!promoCounted) {
        await StoreOrdersService.removeUncountedUnpaidOrder(orderId)
      }
      const message = reservationError instanceof Error ? reservationError.message : 'Insufficient stock'
      return NextResponse.json({ error: message }, { status: 409 })
    }

    return NextResponse.json({
      orderId,
      referralApplied: Boolean(referral),
      ...(referral ? { referralCode: referral.referralCode } : {}),
    })
  } catch (e: any) {
    logger.error('Checkout failed', { error: e?.message })
    return NextResponse.json({ error: e?.message || 'Checkout failed' }, { status: 500 })
  }
}
