'use client'

import React, { use, useCallback, useEffect, useId, useMemo, useState } from 'react'
import Link from 'next/link'
import { ChevronDown, CreditCard, ShoppingCart } from 'lucide-react'
import { useTranslations } from 'next-intl'
import type { Locale } from '@/i18n/shared'
import { ROUTES } from '@/constants/routes'
import RingRightRailLayout from '@/components/layout/ring-right-rail-layout'
import { DavinciCenterPane } from '@/components/layout/davinci-center-pane'
import { cn } from '@/lib/utils'
import { davinciBeamInnerSurface, davinciGlassSurface } from '@/lib/ui/davinci'
import { useCursorFeed } from '@/hooks/use-cursor-feed'
import { buildFilterFingerprint } from '@/lib/pagination/filter-fingerprint'
import { normalizePaginatedResponse } from '@/lib/pagination/normalize-paginated-response'
import { readBuyerShipment, readOpportunityOffer, type OpportunityOffer } from '@/features/store/lib/order-dashboard'
import type { BuyerOrderLine, BuyerOrderPayment } from '@/features/store/lib/buyer-order-view'
import { useOptionalStore } from '@/features/store/context'
import { useStoreHrefs } from '@/features/store/context/store-surface-context'
import { useOptionalStorePaymentMethods, resolveStorePriceCurrency, type StorePaymentMethods } from '@/features/store/currency-context'
import { priceCartLine } from '@/features/store/lib/cart-pricing'

const INSET = 'px-4 sm:px-5 lg:px-6'
const BAND_Y = 'py-12 sm:py-14 lg:py-16'

const STATUS_LABEL = {
  new: 'statuses.new',
  paid: 'statuses.paid',
  processing: 'statuses.processing',
  shipped: 'statuses.shipped',
  delivered: 'statuses.delivered',
  completed: 'statuses.completed',
  canceled: 'statuses.canceled',
  cancelled: 'statuses.cancelled',
} as const

const PAYMENT_STATUSES = new Set([
  'pending',
  'processing',
  'paid',
  'failed',
  'cancelled',
  'refunded',
  'partially_refunded',
])

const PAYMENT_METHODS = new Set([
  'card',
  'wayforpay',
  'stripe',
  'paypal',
  'credit',
  'ring',
  'crypto',
  'token',
  'cash',
  'cod',
  'invoice',
])

type OrderRow = {
  id: string
  status?: string
  createdAt?: string
  total?: number
  subtotal?: number
  shippingCost?: number
  discountAmount?: number
  promoCode?: string
  shipments?: unknown
  shipment?: unknown
  payment?: BuyerOrderPayment
  lines?: BuyerOrderLine[]
}

function formatMoney(amount: number | undefined, currency: string, locale: string): string {
  if (typeof amount !== 'number' || !Number.isFinite(amount)) return ''
  const value = amount.toLocaleString(locale, { minimumFractionDigits: 2, maximumFractionDigits: 2 })
  return currency ? `${value} ${currency}` : value
}

export default function MyOrdersClient({ params }: { params: Promise<{ locale: Locale }> }) {
  const resolvedParams = use(params)
  const locale = resolvedParams.locale
  const t = useTranslations('modules.store.myOrders')
  const limit = 20
  const [needsAuth, setNeedsAuth] = useState(false)
  const [offers, setOffers] = useState<OpportunityOffer[]>([])

  const filterFingerprint = useMemo(
    () => buildFilterFingerprint('my-orders', { scope: 'buyer' }),
    [],
  )

  const fetchPage = useCallback(async (cursor: string | null) => {
    const url = `/api/store/orders?limit=${limit}${cursor ? `&startAfter=${encodeURIComponent(cursor)}&afterId=${encodeURIComponent(cursor)}` : ''}`
    const res = await fetch(url, { cache: 'no-store' })
    if (res.status === 401) {
      setNeedsAuth(true)
      return normalizePaginatedResponse<OrderRow>({ items: [], lastVisible: null, hasMore: false }, limit)
    }
    const data = res.ok ? await res.json() : { items: [] }
    return normalizePaginatedResponse<OrderRow>(
      {
        items: data.items || [],
        lastVisible: data.lastVisible,
        cursor: data.cursor ?? data.lastVisible,
        hasMore: data.hasMore,
      },
      limit,
    )
  }, [])

  const { items, setItems, loading, hasMore, sentinelRef, error } = useCursorFeed<OrderRow>({
    moduleId: 'my-orders',
    locale,
    limit,
    filterFingerprint,
    initialItems: [],
    initialCursor: null,
    fetchPage,
  })

  const refresh = useCallback(async () => {
    const page = await fetchPage(null)
    setItems((current) => {
      if (!page.items.length) return current
      const fresh = new Map(page.items.map((item) => [item.id, item]))
      const merged = current.map((item) => fresh.get(item.id) ?? item)
      const seen = new Set(merged.map((item) => item.id))
      return [...page.items.filter((item) => !seen.has(item.id)), ...merged]
    })
  }, [fetchPage, setItems])

  useEffect(() => {
    const handle = window.setInterval(() => {
      if (document.visibilityState !== 'visible') return
      void refresh()
    }, 20000)
    return () => window.clearInterval(handle)
  }, [refresh])

  useEffect(() => {
    let cancelled = false
    void (async () => {
      try {
        const res = await fetch(
          '/api/opportunities/search?types=collective_order,vendor_listing&limit=8&sortBy=dateCreated&sortOrder=desc',
          { cache: 'no-store' },
        )
        if (!res.ok) return
        const data = await res.json()
        const rows = Array.isArray(data.opportunities) ? data.opportunities : []
        const parsed = rows
          .map((row: unknown) => readOpportunityOffer(row))
          .filter((row: OpportunityOffer | null): row is OpportunityOffer => Boolean(row))
        if (!cancelled) setOffers(parsed)
      } catch {
        if (!cancelled) setOffers([])
      }
    })()
    return () => {
      cancelled = true
    }
  }, [])

  const groupBuys = offers.filter((offer) => offer.type === 'collective_order')
  const sales = offers.filter((offer) => offer.type !== 'collective_order')

  return (
    <RingRightRailLayout flushCenterPane showRightRail={false}>
      <DavinciCenterPane contentClassName="!p-0">
        <div className="w-full min-w-0" data-locale={locale}>
          <section className={cn(BAND_Y, 'bg-[color-mix(in_oklch,var(--davinci-beam)_8%,transparent)]')}>
            <div className={cn('w-full', INSET)}>
              <header className="mb-8 flex flex-wrap items-end justify-between gap-3">
                <div>
                  <h1 className="text-3xl font-semibold text-foreground sm:text-4xl">{t('title')}</h1>
                  <p className="mt-2 max-w-2xl text-muted-foreground">{t('subtitle')}</p>
                </div>
                <p className="text-xs text-muted-foreground">{t('live')}</p>
              </header>

              <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1.5fr)_minmax(18rem,0.8fr)]">
                <div className="min-w-0 space-y-3">
                  <CurrentCartCard locale={locale} />
                  <h2 className="pt-3 text-lg font-semibold text-foreground">{t('history')}</h2>
                  {error ? <div className="text-sm text-destructive">{error}</div> : null}
                  {needsAuth ? (
                    <Link href={ROUTES.LOGIN(locale)} className={cn(davinciGlassSurface, 'block p-4 text-sm')}>
                      {t('signIn')}
                    </Link>
                  ) : null}
                  {!needsAuth && items.length === 0 ? (
                    <div className={cn(davinciGlassSurface, 'p-4 text-muted-foreground')}>
                      {loading ? t('loading') : t('empty')}
                    </div>
                  ) : (
                    items.map((order) => (
                      <OrderCard key={order.id} order={order} locale={locale} />
                    ))
                  )}
                  {loading && items.length > 0 ? (
                    <div className="py-4 text-center text-sm text-muted-foreground">{t('loading')}</div>
                  ) : null}
                  {hasMore ? <div ref={sentinelRef} className="h-10" aria-hidden /> : null}
                </div>

                <aside className="min-w-0 space-y-4">
                  <OfferColumn
                    title={t('groupBuys')}
                    hint={t('groupBuysHint')}
                    empty={t('noOffers')}
                    conditionsLabel={t('conditions')}
                    offers={groupBuys}
                    locale={locale}
                  />
                  <OfferColumn
                    title={t('sales')}
                    hint={t('salesHint')}
                    empty={t('noOffers')}
                    conditionsLabel={t('conditions')}
                    offers={sales}
                    locale={locale}
                  />
                </aside>
              </div>
            </div>
          </section>
        </div>
      </DavinciCenterPane>
    </RingRightRailLayout>
  )
}

function CurrentCartCard({ locale }: { locale: Locale }) {
  const t = useTranslations('modules.store.myOrders')
  const storeHrefs = useStoreHrefs(locale)
  const store = useOptionalStore()
  const currency = useOptionalStorePaymentMethods()
  const [open, setOpen] = useState(false)
  const panelId = useId()

  const items = store?.cartItems ?? []
  const count = store?.totalItems ?? 0
  const totals = store?.totalPriceByCurrency ?? {}

  const totalLabel = Object.entries(totals)
    .filter(([, amount]) => amount > 0)
    .map(([code, amount]) =>
      currency ? currency.displayPrice(amount, code as StorePaymentMethods) : formatMoney(amount, code, locale),
    )
    .join(' + ')

  return (
    <section className={cn(davinciGlassSurface, 'overflow-hidden')}>
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-expanded={open}
        aria-controls={panelId}
        className="flex w-full items-center gap-3 p-4 text-left"
      >
        <span className={cn(davinciBeamInnerSurface, 'inline-flex size-10 shrink-0 items-center justify-center')}>
          <ShoppingCart className="size-5" aria-hidden />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block font-medium text-foreground">{t('currentCart')}</span>
          <span className="block text-sm text-muted-foreground">
            {count > 0 ? t('cartSummary', { count }) : t('cartEmpty')}
            {count > 0 && totalLabel ? <span className="tabular-nums"> · {totalLabel}</span> : null}
          </span>
        </span>
        <ChevronDown
          className={cn('size-5 shrink-0 text-muted-foreground transition-transform', open && 'rotate-180')}
          aria-hidden
        />
      </button>
      {open ? (
        <div id={panelId} className="border-t border-border/50 px-4 pb-4 pt-3">
          {items.length === 0 ? (
            <p className="text-sm text-muted-foreground">{t('cartEmpty')}</p>
          ) : (
            <ul className="space-y-2">
              {items.map((item) => {
                const unit = item.finalPrice ?? parseFloat(String(item.product.price || '0'))
                const priced = priceCartLine(unit, item.quantity, item.product.promotions)
                const from = resolveStorePriceCurrency(item.product.currency as StorePaymentMethods)
                const money = (amount: number) =>
                  currency ? currency.displayPrice(amount, from) : formatMoney(amount, from, locale)
                return (
                  <li key={item.product.id} className="flex items-start justify-between gap-3 text-sm">
                    <div className="min-w-0">
                      <Link
                        href={storeHrefs.product(item.product.id)}
                        className="block truncate font-medium text-foreground"
                      >
                        {item.product.name}
                      </Link>
                      <span className="text-xs text-muted-foreground">
                        {item.waiting ? t('waiting') : `${item.quantity} × ${money(unit)}`}
                      </span>
                    </div>
                    <span className="shrink-0 tabular-nums text-foreground">{money(priced.lineTotal)}</span>
                  </li>
                )
              })}
            </ul>
          )}
          <Link
            href={storeHrefs.cart}
            className="mt-4 inline-flex text-sm font-medium text-[var(--davinci-beam)]"
          >
            {t('viewCart')}
          </Link>
        </div>
      ) : null}
    </section>
  )
}

function OrderCard({ order, locale }: { order: OrderRow; locale: Locale }) {
  const t = useTranslations('modules.store.myOrders')
  const storeHrefs = useStoreHrefs(locale)
  const shipment = readBuyerShipment(order)
  const statusKey = order.status || 'new'
  const labelKey = statusKey in STATUS_LABEL ? STATUS_LABEL[statusKey as keyof typeof STATUS_LABEL] : null
  const statusLabel = labelKey ? t(labelKey) : statusKey
  const placed = order.createdAt ? new Date(order.createdAt).toLocaleString(locale) : ''
  const lines = Array.isArray(order.lines) ? order.lines : []
  const payment = order.payment
  const currency = lines.find((line) => line.currency)?.currency || payment?.currency || ''
  const money = (amount?: number) => formatMoney(amount, currency, locale)
  const itemCount = lines.reduce((sum, line) => sum + line.quantity, 0)

  const methodLabel = payment?.method
    ? PAYMENT_METHODS.has(payment.method)
      ? t(`paymentMethods.${payment.method}`)
      : payment.method
    : t('paymentUnknown')
  const paymentStatusLabel = payment?.status
    ? PAYMENT_STATUSES.has(payment.status)
      ? t(`paymentStatuses.${payment.status}`)
      : payment.status
    : null
  const cardLabel = payment?.cardLast4
    ? `${payment.cardType || payment.paymentSystem || ''} •••• ${payment.cardLast4}`.trim()
    : null

  return (
    <article className={cn(davinciGlassSurface, 'p-4')}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="truncate font-medium text-foreground">#{order.id}</div>
          {placed ? <div className="text-xs text-muted-foreground">{t('placed')} {placed}</div> : null}
        </div>
        <div className={cn(davinciBeamInnerSurface, 'px-3 py-1 text-sm font-medium tabular-nums')}>
          {t('status')}: {statusLabel}
        </div>
      </div>

      {typeof order.total === 'number' ? (
        <div className="mt-3 flex items-baseline justify-between gap-3">
          <span className="text-sm text-muted-foreground">
            {t('total')}
            {itemCount > 0 ? ` · ${t('itemCount', { count: itemCount })}` : ''}
          </span>
          <span className="text-lg font-semibold tabular-nums text-foreground">{money(order.total)}</span>
        </div>
      ) : null}

      <div className={cn(davinciBeamInnerSurface, 'mt-3 space-y-1 px-3 py-2 text-sm')}>
        <div className="flex items-center gap-2 font-medium text-foreground">
          <CreditCard className="size-4" aria-hidden />
          {t('payment')}
        </div>
        <div className="text-muted-foreground">
          {methodLabel}
          {payment?.processor && payment.processor !== payment.method ? ` (${payment.processor})` : ''}
          {paymentStatusLabel ? ` · ${paymentStatusLabel}` : ''}
        </div>
        {cardLabel ? <div className="text-muted-foreground">{cardLabel}</div> : null}
        {payment?.paidAt ? (
          <div className="text-muted-foreground">
            {t('paidAt')} {new Date(payment.paidAt).toLocaleString(locale)}
          </div>
        ) : null}
        {payment?.reference ? (
          <div className="break-all text-xs text-muted-foreground">
            {t('paymentReference')}: <span className="font-mono">{payment.reference}</span>
          </div>
        ) : null}
        {typeof payment?.refundedAmount === 'number' && payment.refundedAmount > 0 ? (
          <div className="text-muted-foreground">
            {t('refunded')}: {money(payment.refundedAmount)}
          </div>
        ) : null}
      </div>

      {lines.length > 0 ? (
        <div className="mt-3">
          <div className="text-sm font-medium text-foreground">{t('items')}</div>
          <ul className="mt-1 divide-y divide-border/40 text-sm">
            {lines.map((line, index) => (
              <li key={`${line.productId}-${index}`} className="flex items-start justify-between gap-3 py-1.5">
                <span className="min-w-0">
                  <span className="block truncate text-foreground">{line.name || line.productId}</span>
                  <span className="text-xs text-muted-foreground">
                    {line.quantity} × {money(line.unitPrice)}
                  </span>
                </span>
                <span className="shrink-0 tabular-nums text-foreground">{money(line.lineTotal)}</span>
              </li>
            ))}
          </ul>
          {order.discountAmount ? (
            <div className="mt-1 flex justify-between text-xs text-muted-foreground">
              <span>
                {t('discount')}
                {order.promoCode ? ` (${order.promoCode})` : ''}
              </span>
              <span className="tabular-nums">-{money(order.discountAmount)}</span>
            </div>
          ) : null}
          {typeof order.shippingCost === 'number' ? (
            <div className="mt-1 flex justify-between text-xs text-muted-foreground">
              <span>{t('shipping')}</span>
              <span className="tabular-nums">
                {order.shippingCost <= 0 ? t('freeShipping') : money(order.shippingCost)}
              </span>
            </div>
          ) : null}
        </div>
      ) : null}

      <div className="mt-3 text-sm text-muted-foreground">
        <div>
          {t('shipment')}: {shipment?.status || t('noShipment')}
        </div>
        {shipment?.number ? (
          <div>
            {t('tracking')}: <span className="font-mono text-foreground">{shipment.number}</span>
          </div>
        ) : null}
      </div>
      <Link
        href={storeHrefs.order(order.id)}
        className="mt-3 inline-flex text-sm font-medium text-[var(--davinci-beam)]"
      >
        {t('open')}
      </Link>
    </article>
  )
}

function OfferColumn({
  title,
  hint,
  empty,
  conditionsLabel,
  offers,
  locale,
}: {
  title: string
  hint: string
  empty: string
  conditionsLabel: string
  offers: OpportunityOffer[]
  locale: Locale
}) {
  return (
    <section className={cn(davinciGlassSurface, 'p-4')}>
      <h2 className="text-lg font-semibold text-foreground">{title}</h2>
      <p className="mt-1 text-sm text-muted-foreground">{hint}</p>
      {offers.length === 0 ? (
        <p className="mt-3 text-sm text-muted-foreground">{empty}</p>
      ) : (
        <ul className="mt-3 space-y-2">
          {offers.map((offer) => (
            <li key={offer.id} className={cn(davinciBeamInnerSurface, 'px-3 py-2')}>
              <Link href={ROUTES.OPPORTUNITY(offer.id, locale)} className="font-medium text-foreground">
                {offer.title}
              </Link>
              {offer.conditions ? (
                <p className="mt-1 text-xs text-muted-foreground">
                  {conditionsLabel}: {offer.conditions}
                </p>
              ) : null}
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
